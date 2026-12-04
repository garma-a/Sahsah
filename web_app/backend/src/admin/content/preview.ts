import { createHmac, randomUUID } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import type { DatabaseConnection } from "../../database/connection.js";
import { packPreviewGrants, questionPacks, staffAuditEvents } from "../../database/schema/index.js";
import { packPreviewTokenHash } from "../../gameplay/content-preview/token.js";
import { applyOnce, recordAudit } from "../audit.js";
import { StaffError } from "../staff-service.js";
import type { AdminConfig } from "../config.js";

const ACTION = "content.pack.preview";

export async function createPackPreview(
  database: DatabaseConnection,
  config: Pick<AdminConfig, "sessionSecret" | "websiteBaseUrl">,
  { actorId, requestKey, packId }: { actorId: string; requestKey: string; packId: unknown },
) {
  if (typeof packId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(packId))
    throw new StaffError("not_found", 404);

  // A random grant ID seeds a 32-byte token under the admin-only secret. This lets an
  // interrupted request recover the URL from its audit receipt without storing the token.
  const tokenFor = (id: string) =>
    createHmac("sha256", config.sessionSecret).update(`${ACTION}:${id}`).digest("base64url");
  const linkFor = (token: string) => ({ url: new URL(`/preview#${token}`, config.websiteBaseUrl).href });

  const grantId = randomUUID();
  const token = tokenFor(grantId);
  const issued = await applyOnce(database, async (tx) => {
    await recordAudit(tx, { id: grantId, staffId: actorId, action: ACTION, targetKind: "pack", targetKey: packId, requestKey });
    const [pack] = await tx.select({ id: questionPacks.id }).from(questionPacks)
      .where(eq(questionPacks.id, packId)).for("key share");
    if (!pack) throw new StaffError("not_found", 404);
    await tx.insert(packPreviewGrants).values({
      id: grantId,
      tokenHash: packPreviewTokenHash(token),
      packId,
      staffAccountId: actorId,
      expiresAt: sql`now() + interval '30 minutes'`,
    });
    return linkFor(token);
  });
  if ("url" in issued) return issued;

  const [grant] = await database.db.select({ id: packPreviewGrants.id, hash: packPreviewGrants.tokenHash })
    .from(staffAuditEvents)
    .innerJoin(packPreviewGrants, eq(packPreviewGrants.id, staffAuditEvents.id))
    .where(and(
      eq(staffAuditEvents.requestKey, requestKey),
      eq(staffAuditEvents.actionCode, ACTION),
      eq(packPreviewGrants.packId, packId),
      eq(packPreviewGrants.staffAccountId, actorId),
      gt(packPreviewGrants.expiresAt, sql`clock_timestamp()`),
    ));
  if (!grant) throw new StaffError("preview_replay_unavailable", 409);
  const replayToken = tokenFor(grant.id);
  if (!packPreviewTokenHash(replayToken).equals(grant.hash))
    throw new StaffError("preview_replay_unavailable", 409);
  return linkFor(replayToken);
}
