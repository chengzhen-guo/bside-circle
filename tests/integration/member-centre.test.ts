import { describe, expect, it } from "vitest";
import { createTestDb, makeUser } from "../helpers/db";
import { organizationRoles, organizations } from "@/src/db/schema";
import {
  decideApplication,
  listPendingApplications,
  listRequiredDocuments,
  myMembershipStatus,
  seedDraftLegalDocuments,
  startApplication,
  submitApplication,
} from "@/src/governance/membership";

const on = { enabled: true };

describe("member centre read models", () => {
  it("shows status, lists pending only to reviewers, activates after approval", async () => {
    const db = await createTestDb();
    const [coop] = await db.insert(organizations).values({ slug: "coop", name: "Coop", type: "community_coop" }).returning();
    await seedDraftLegalDocuments(db, coop.id);
    const docs = await listRequiredDocuments(db, coop.id);
    expect(docs).toHaveLength(4);

    const applicant = await makeUser(db);
    const reviewer = await makeUser(db);
    const outsider = await makeUser(db);
    await db.insert(organizationRoles).values({ organizationId: coop.id, userId: reviewer.id, role: "membership_reviewer" });

    const app = await startApplication(db, applicant, coop.id, "I want to help organise events", on);
    await submitApplication(db, applicant, app.id, docs.map((d) => d.id), on);

    expect((await myMembershipStatus(db, applicant, coop.id, on)).member).toBe(false);
    await expect(listPendingApplications(db, outsider, coop.id, on)).rejects.toMatchObject({ code: "forbidden" });
    const pending = await listPendingApplications(db, reviewer, coop.id, on);
    expect(pending.map((p) => p.id)).toEqual([app.id]);
    expect(JSON.stringify(pending)).not.toContain("@example.invalid");

    await decideApplication(db, reviewer, app.id, "approve", "board-res-2026-001", on);
    expect((await myMembershipStatus(db, applicant, coop.id, on)).member).toBe(true);
    expect(await listPendingApplications(db, reviewer, coop.id, on)).toHaveLength(0);
  });

  it("read models are disabled without the flag", async () => {
    const db = await createTestDb();
    const u = await makeUser(db);
    await expect(myMembershipStatus(db, u, "x")).rejects.toMatchObject({ code: "feature_disabled" });
  });
});
