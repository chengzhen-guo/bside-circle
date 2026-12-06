import { describe, expect, it } from "vitest";
import { createTestDb, makeUser } from "../helpers/db";
import { getOpsMetrics } from "@/src/ops/metrics";
import { discover } from "@/src/ai/discover";
import { ConnectorGateway } from "@/src/connectors/gateway";
import { seedSourcePolicies } from "@/src/db/seed-data";
import { createPost } from "@/src/domain/posts";
import { createReport, listOpenCases, applyModeration } from "@/src/safety/moderation";

describe("ops metrics", () => {
  it("aggregates search, content and safety metrics for moderators only", async () => {
    const db = await createTestDb();
    await seedSourcePolicies(db);
    const mod = await makeUser(db, "moderator");
    const u = await makeUser(db);
    await createPost(db, u, { channel: "lifestyle", title: "冷泡乌龙", body: "分享方法" });
    const gw = new ConnectorGateway(db, [], { enabled: true });
    await discover(db, u, { text: "冷泡乌龙", locale: "zh-CN" }, { gateway: gw });
    await discover(db, u, { text: "curling mississauga", locale: "en-CA" }, { gateway: gw });
    const { post } = await createPost(db, u, { channel: "discussion", title: "讨论", body: "内容" });
    await createReport(db, mod, { targetType: "post", targetId: post.id, reason: "spam" });
    const [kase] = await listOpenCases(db, mod);
    await applyModeration(db, mod, { caseId: kase.id, targetType: "post", targetId: post.id, action: "dismiss" });

    await expect(getOpsMetrics(db, u)).rejects.toMatchObject({ code: "forbidden" });
    const m = await getOpsMetrics(db, mod);
    const ai = m.searches.find((s) => s.surface === "ai")!;
    expect(ai.total).toBe(2);
    expect(ai.zeroResult).toBe(1);
    expect(ai.zeroRate).toBe(0.5);
    expect(m.content.nativePosts).toBe(2);
    expect(m.users.total).toBe(2);
    expect(m.safety.reports).toBe(1);
    expect(m.safety.openCases).toBe(0);
    expect(m.safety.medianHoursToResolve).not.toBeNull();
  });
});
