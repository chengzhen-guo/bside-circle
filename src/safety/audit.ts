import type { Db } from "@/src/db/types";
import { auditLogs } from "@/src/db/schema";

export async function audit(
  db: Db,
  entry: {
    actorId: string | null;
    action: string;
    targetType?: string;
    targetId?: string;
    organizationId?: string;
    metadata?: Record<string, unknown>;
  },
) {
  await db.insert(auditLogs).values(entry);
}
