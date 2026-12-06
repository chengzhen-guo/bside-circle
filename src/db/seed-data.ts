/**
 * Seed data. Everything user-facing here is SYNTHETIC (is_synthetic = true, ADR-0007):
 * fictional people, fictional posts, `example.invalid` emails.
 */
import { eq } from "drizzle-orm";
import type { Db } from "./types";
import { organizations, organizationRoles, profiles, sourcePolicies, users } from "./schema";
import { hashPassword } from "@/src/lib/password";
import { createPost } from "@/src/domain/posts";
import { torontoDayStart, torontoWeekday } from "@/src/lib/time";
import type { Actor } from "@/src/domain/actor";
import { seedDraftLegalDocuments } from "@/src/governance/membership";

export const SOURCE_POLICY_SEED = [
  {
    source: "mock-events",
    displayName: "Mock Events (synthetic fixtures)",
    approvalStatus: "approved" as const,
    allowedUses: ["search", "display", "summarize"],
    attributionRequired: true,
    reliability: 60,
    notes: "Synthetic test provider. Approved for local/dev pipeline verification only.",
  },
  { source: "xiaohongshu", displayName: "小红书", approvalStatus: "pending" as const, allowedUses: [], attributionRequired: true, reliability: 50, notes: "No verified official search API. Creator-authorized import only, pending legal review." },
  { source: "eventbrite", displayName: "Eventbrite", approvalStatus: "pending" as const, allowedUses: [], attributionRequired: true, reliability: 70, notes: "API eligibility and display/caching terms not yet verified." },
  { source: "meetup", displayName: "Meetup", approvalStatus: "pending" as const, allowedUses: [], attributionRequired: true, reliability: 70, notes: "API eligibility not yet verified." },
  { source: "google-places", displayName: "Google Places", approvalStatus: "pending" as const, allowedUses: [], attributionRequired: true, reliability: 80, notes: "Official Places API only; attribution and caching limits apply." },
];

export async function seedSourcePolicies(db: Db, opts: { includeMock?: boolean } = {}) {
  for (const p of SOURCE_POLICY_SEED) {
    if (p.source === "mock-events" && opts.includeMock === false) continue;
    await db
      .insert(sourcePolicies)
      .values({ ...p, termsReviewedAt: p.approvalStatus === "approved" ? new Date() : null })
      .onConflictDoNothing({ target: sourcePolicies.source });
  }
}

async function upsertUser(
  db: Db,
  u: { email: string; handle: string; displayName: string; role?: "user" | "moderator" | "admin"; city?: string; bio?: string; interests?: string[]; password: string; synthetic: boolean },
): Promise<Actor> {
  const [existing] = await db.select().from(users).where(eq(users.email, u.email));
  let id = existing?.id;
  if (!id) {
    [{ id }] = await db
      .insert(users)
      .values({ email: u.email, passwordHash: await hashPassword(u.password), role: u.role ?? "user", isSynthetic: u.synthetic })
      .returning({ id: users.id });
    await db.insert(profiles).values({
      userId: id,
      handle: u.handle,
      displayName: u.displayName,
      city: u.city ?? null,
      bio: u.bio ?? "",
      interests: u.interests ?? [],
    });
  }
  return { id: id!, role: u.role ?? "user", status: "active", handle: u.handle, displayName: u.displayName, locale: "zh-CN" };
}

export async function seed(db: Db, opts: { adminPassword: string; now?: Date }) {
  const now = opts.now ?? new Date();
  await seedSourcePolicies(db);

  await db
    .insert(organizations)
    .values([
      { slug: "circle-coop", name: "B-Side Circle Community Co-operative (proposed)", type: "community_coop", legalStatus: "proposed" },
      { slug: "circle-tech", name: "B-Side Circle Technology (proposed)", type: "tech_company", legalStatus: "proposed" },
    ])
    .onConflictDoNothing();

  const admin = await upsertUser(db, {
    email: "admin@example.invalid",
    handle: "circle_admin",
    displayName: "Circle Admin",
    role: "admin",
    password: opts.adminPassword,
    synthetic: true,
  });
  const [coop] = await db.select().from(organizations).where(eq(organizations.slug, "circle-coop"));
  await db.insert(organizationRoles).values({ organizationId: coop.id, userId: admin.id, role: "admin" }).onConflictDoNothing();
  await seedDraftLegalDocuments(db, coop.id);

  const demoPw = opts.adminPassword + "-demo";
  const mei = await upsertUser(db, { email: "mei@example.invalid", handle: "demo_mei", displayName: "Mei（示例）", city: "markham", bio: "示例账户：喜欢喝茶和桌游。", interests: ["喝茶", "桌游"], password: demoPw, synthetic: true });
  const alex = await upsertUser(db, { email: "alex@example.invalid", handle: "demo_alex", displayName: "Alex (demo)", city: "north-york", bio: "Demo account: badminton & photography.", interests: ["badminton", "photography"], password: demoPw, synthetic: true });
  const lin = await upsertUser(db, { email: "lin@example.invalid", handle: "demo_lin", displayName: "Lin（示例）", city: "richmond-hill", bio: "示例账户：周末徒步、做点小副业。", interests: ["徒步", "副业"], password: demoPw, synthetic: true });

  const existingPosts = await db.query.posts.findFirst();
  if (existingPosts) return { admin };

  const toSat = (6 - torontoWeekday(now) + 7) % 7;
  const at = (dayOffset: number, hour: number) => new Date(torontoDayStart(now, toSat + dayOffset).getTime() + hour * 3600_000);

  const P = [
    { by: mei, channel: "companions", title: "周六万锦桌游 + 喝茶，找 3–4 位搭子", body: "想周六下午在万锦找个茶馆一起玩桌游（卡坦岛 / 璀璨宝石），新手也欢迎，AA 茶水。示例帖子。", city: "markham", tags: ["桌游", "喝茶"], eventStartsAt: at(0, 14) },
    { by: alex, channel: "companions", title: "Badminton doubles in North York this Sunday", body: "Casual doubles, intermediate level. Looking for 2 more players. Court costs split evenly. Demo post.", city: "north-york", tags: ["badminton", "sports"], eventStartsAt: at(1, 10), locale: "en-CA" },
    { by: lin, channel: "companions", title: "列治文山周末徒步，轻松 6 公里", body: "周日早上在列治文山的步道走走，配速随意，结束后可以一起吃个 brunch。示例帖子。", city: "richmond-hill", tags: ["徒步", "hiking"], eventStartsAt: at(1, 9) },
    { by: mei, channel: "lifestyle", title: "最近在家试了冷泡乌龙，分享方法", body: "一升冷水 + 10 克乌龙，冰箱放 8 小时。比热泡更甘甜。大家有什么好茶推荐？示例帖子。", city: "markham", tags: ["喝茶", "生活"] },
    { by: alex, channel: "showcase", title: "Street photography from Kensington Market", body: "A small series shot on a 35mm prime last weekend. Feedback welcome! Demo post.", city: "toronto", tags: ["photography", "摄影"], locale: "en-CA" },
    { by: lin, channel: "side-projects", title: "做了一个记账小工具，想找人一起打磨", body: "业余做的个人记账网页，开源、不收费。想找对产品或前端感兴趣的朋友一起交流。示例帖子。", city: "richmond-hill", tags: ["副业", "开源"] },
    { by: alex, channel: "discussion", title: "What would make a good community library in Scarborough?", body: "Thinking about a book-swap shelf at a community centre. What rules worked for you? Demo post.", city: "scarborough", tags: ["reading", "community"], locale: "en-CA" },
    { by: mei, channel: "connections", title: "新来多伦多，想认识喜欢读书的朋友", body: "刚搬到北约克，平时喜欢看小说和散文，想找读书会或者一起去图书馆的朋友。示例帖子。", city: "north-york", tags: ["读书"] },
    { by: lin, channel: "companions", title: "下周五晚上多伦多市区小酌", body: "下周五下班后在市区找一家安静的精酿酒吧聊聊天，2–4 人。示例帖子。", city: "toronto", tags: ["小酌", "drinks"], eventStartsAt: at(6, 19) },
    { by: alex, channel: "lifestyle", title: "Best dim sum in Richmond Hill?", body: "Visiting family next month — where do locals go for weekend dim sum? Demo post.", city: "richmond-hill", tags: ["food"], locale: "en-CA" },
  ] as const;

  for (const p of P) {
    await createPost(
      db,
      p.by,
      {
        channel: p.channel,
        title: p.title,
        body: p.body,
        city: p.city,
        tags: [...p.tags],
        eventStartsAt: "eventStartsAt" in p ? p.eventStartsAt : null,
        locale: "locale" in p ? p.locale : "zh-CN",
      },
      { isSynthetic: true },
    );
  }
  return { admin };
}
