import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/src/db/types";
import { follows, profiles, users } from "@/src/db/schema";
import { AppError } from "@/src/lib/errors";
import { areaById } from "@/src/lib/geo";
import { requireActive, type Viewer } from "./actor";

/** Public profile — never exposes email or precise location. */
export async function getProfileByHandle(db: Db, viewer: Viewer, handle: string) {
  const [row] = await db
    .select({
      userId: profiles.userId,
      handle: profiles.handle,
      displayName: profiles.displayName,
      bio: profiles.bio,
      city: profiles.city,
      interests: profiles.interests,
      status: users.status,
      isSynthetic: users.isSynthetic,
      createdAt: users.createdAt,
      followers: sql<number>`(select count(*)::int from ${follows} f where f.followee_id = ${profiles.userId})`,
    })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(eq(profiles.handle, handle))
    .limit(1);
  if (!row || row.status === "deleted") throw new AppError("not_found");
  let following = false;
  if (viewer) {
    following = !!(
      await db
        .select()
        .from(follows)
        .where(and(eq(follows.followerId, viewer.id), eq(follows.followeeId, row.userId)))
    ).length;
  }
  return { ...row, following };
}

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(40),
  bio: z.string().trim().max(500).default(""),
  city: z
    .string()
    .trim()
    .max(40)
    .optional()
    .nullable()
    .transform((c) => (c ? (areaById(c)?.id ?? null) : null)),
  interests: z.array(z.string().trim().min(1).max(24)).max(12).default([]),
});

export async function updateProfile(db: Db, viewer: Viewer, input: z.input<typeof profileUpdateSchema>) {
  const actor = requireActive(viewer);
  const data = profileUpdateSchema.parse(input);
  await db.update(profiles).set(data).where(eq(profiles.userId, actor.id));
}

export async function toggleFollow(db: Db, viewer: Viewer, followeeId: string) {
  const actor = requireActive(viewer);
  if (actor.id === followeeId) throw new AppError("invalid", "self_follow");
  const where = and(eq(follows.followerId, actor.id), eq(follows.followeeId, followeeId));
  if ((await db.select().from(follows).where(where)).length) {
    await db.delete(follows).where(where);
    return false;
  }
  await db.insert(follows).values({ followerId: actor.id, followeeId });
  return true;
}
