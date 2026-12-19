import { createHash, randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { DatabaseConnection } from "../../database/connection.js";
import { mediaAssets, promoPosters } from "../../database/schema/index.js";
import { applyOnce, recordAudit, requestKeySeen } from "../audit.js";
import { inspectMedia, MediaRefusal } from "../content/inspect.js";
import { assetIdFor } from "../content/service.js";
import { logStorageWriteFailure, putOnce, type AdminMedia } from "../content/storage.js";
import { StaffError } from "../staff-service.js";
import { cleanLink, instant, LIMITS, text } from "./validation.js";

const PAGE_SIZE = 25;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_POSITION = 2147483647;
const POSTER_BODY_LIMIT = 240;
const POSTER_TAG_LIMIT = 40;
type Actor = { actorId: string; requestKey: string };

function posterId(value: unknown) {
  if (typeof value !== "string" || !UUID.test(value)) throw new StaffError("not_found", 404);
  return value;
}

function fieldsOf(raw: Record<string, unknown>) {
  const linkLabel = text(raw.linkLabel, "link_label", LIMITS.label, false);
  const linkLabelFranco = text(raw.linkLabelFranco, "link_label_franco", LIMITS.label, false);
  const linkUrl = text(raw.linkUrl, "link_url", LIMITS.link, false);
  if (!!linkLabel !== !!linkUrl || (linkLabelFranco && !linkUrl)) throw new StaffError("link_incomplete");

  const startsAt = instant(raw.startsAt, "starts_at", false);
  const endsAt = instant(raw.endsAt, "ends_at", false);
  if (
    [startsAt, endsAt].some((date) => date && (!/^\d{4}-/.test(date) || date.startsWith("0000"))) ||
    (startsAt && endsAt && endsAt <= startsAt)
  ) throw new StaffError("window_invalid");

  const position = typeof raw.position === "string" && /^\d+$/.test(raw.position) ? Number(raw.position) : raw.position;
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position > MAX_POSITION)
    throw new StaffError("invalid_position");

  return {
    title: text(raw.title, "title", LIMITS.title, true)!,
    titleFranco: text(raw.titleFranco, "title_franco", LIMITS.title, false),
    body: text(raw.body, "poster_body", POSTER_BODY_LIMIT, true)!,
    bodyFranco: text(raw.bodyFranco, "poster_body_franco", POSTER_BODY_LIMIT, false),
    tag: text(raw.tag, "poster_tag", POSTER_TAG_LIMIT, false),
    tagFranco: text(raw.tagFranco, "poster_tag_franco", POSTER_TAG_LIMIT, false),
    linkLabel,
    linkLabelFranco,
    linkUrl: linkUrl ? cleanLink(linkUrl) : null,
    startsAt,
    endsAt,
    position,
  };
}

export class PromoPosterAdmin {
  constructor(private readonly database: DatabaseConnection, private readonly media?: AdminMedia) {}

  async list(cursor: string) {
    const [position, id] = cursor.split("|");
    if (cursor && (!/^\d+$/.test(position ?? "") || Number(position) > MAX_POSITION || !id || !UUID.test(id) || cursor !== `${position}|${id}`))
      throw new StaffError("invalid_cursor");

    const rows = await this.database.db
      .select({ poster: promoPosters, imageKey: mediaAssets.storageKey })
      .from(promoPosters)
      .leftJoin(mediaAssets, and(eq(mediaAssets.id, promoPosters.imageAssetId), eq(mediaAssets.accessScope, "public"), eq(mediaAssets.state, "ready"), isNull(mediaAssets.archivedAt)))
      .where(cursor ? sql`(${promoPosters.position}, ${promoPosters.id}) > (${Number(position)}, ${id}::uuid)` : undefined)
      .orderBy(promoPosters.position, promoPosters.id)
      .limit(PAGE_SIZE + 1);
    const last = rows[PAGE_SIZE - 1]?.poster;
    return {
      rows: rows.slice(0, PAGE_SIZE).map(({ poster, imageKey }) => ({
        ...poster,
        imageUrl: imageKey ? this.media?.publicUrl(imageKey) ?? null : null,
      })),
      nextCursor: last && rows.length > PAGE_SIZE ? `${last.position}|${last.id}` : null,
      uploadsEnabled: !!this.media,
    };
  }

  async save(actor: Actor, mode: "create" | "update", raw: Record<string, unknown>, file?: Buffer) {
    const id = mode === "update" ? posterId(raw.id) : randomUUID();
    const fields = fieldsOf(raw);
    if (await requestKeySeen(this.database.db, actor.requestKey)) return { replayed: true };
    if (mode === "create" && !file) throw new StaffError("file_required");
    const asset = file ? await this.upload(actor, file) : undefined;

    return applyOnce(this.database, async (tx) => {
      await recordAudit(tx, {
        staffId: actor.actorId, action: `promo_poster.${mode}`, targetKind: "promo_poster", targetKey: id,
        requestKey: actor.requestKey, details: { ...fields, ...(asset ? { assetId: asset.id } : {}) },
      });
      if (asset) await tx.insert(mediaAssets).values({ ...asset, readyAt: sql`now()` });
      if (mode === "create") {
        await tx.insert(promoPosters).values({ id, ...fields, imageAssetId: asset!.id });
      } else {
        const [updated] = await tx.update(promoPosters)
          .set({ ...fields, ...(asset ? { imageAssetId: asset.id } : {}) })
          .where(eq(promoPosters.id, id)).returning({ id: promoPosters.id });
        if (!updated) throw new StaffError("not_found", 404);
      }
      return { id };
    });
  }

  async change(actor: Actor, idInput: unknown, action: "activate" | "deactivate" | "delete") {
    const id = posterId(idInput);
    return applyOnce(this.database, async (tx) => {
      await recordAudit(tx, { staffId: actor.actorId, action: `promo_poster.${action}`, targetKind: "promo_poster", targetKey: id, requestKey: actor.requestKey });
      const match = eq(promoPosters.id, id);
      const [changed] = action === "delete"
        ? await tx.delete(promoPosters).where(match).returning({ id: promoPosters.id })
        : await tx.update(promoPosters).set({ isActive: action === "activate" }).where(match).returning({ id: promoPosters.id });
      if (!changed) throw new StaffError("not_found", 404);
      return { id };
    });
  }

  private async upload(actor: Actor, file: Buffer) {
    if (!this.media) throw new StaffError("media_not_configured", 503);
    let found;
    try {
      found = inspectMedia(file, "image");
    } catch (error) {
      if (error instanceof MediaRefusal) throw new StaffError(error.code, error.code === "file_too_large" ? 413 : 400);
      throw error;
    }
    const id = assetIdFor(actor.requestKey);
    const sha256 = createHash("sha256").update(file).digest();
    const storageKey = `promo-posters/${id}-${sha256.toString("hex")}.${found.extension}`;
    try {
      await putOnce(this.media, "public", storageKey, file, found.contentType);
    } catch (error) {
      logStorageWriteFailure(error, "public", "promo_poster.upload");
      throw new StaffError("storage_unavailable", 502);
    }
    return {
      id, storageKey, sha256,
      mediaKind: "image", state: "ready", accessScope: "public",
      storageProvider: this.media.provider, storageNamespace: this.media.namespace("public"),
      contentType: found.contentType, byteSize: BigInt(file.length),
      widthPx: found.widthPx, heightPx: found.heightPx, uploadedByStaffId: actor.actorId,
    } satisfies typeof mediaAssets.$inferInsert;
  }
}
