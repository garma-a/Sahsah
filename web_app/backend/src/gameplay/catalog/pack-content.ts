import { and, inArray, isNull } from "drizzle-orm";
import type { SahsahDatabase } from "../../database/connection.js";
import { mediaAssets, questionFormats, questionMedia, questions } from "../../database/schema/index.js";

type Question = typeof questions.$inferSelect;
export type PackContent = {
  questions: Question[];
  media: (typeof questionMedia.$inferSelect)[];
  assets: (typeof mediaAssets.$inferSelect)[];
  /** The composed formats the questions use, whether or not they are archived. */
  formats: (typeof questionFormats.$inferSelect)[];
};

/** The current (not retired) questions of the packs, with their media pins and files. */
export async function loadPackContent(db: SahsahDatabase, packIds: string[]): Promise<PackContent> {
  if (!packIds.length) return { questions: [], media: [], assets: [], formats: [] };
  const current = await db
    .select()
    .from(questions)
    .where(and(inArray(questions.packId, packIds), isNull(questions.retiredAt)))
    .orderBy(questions.packId, questions.slotNumber);
  const ids = current.map((q) => q.id);
  const media = ids.length ? await db.select().from(questionMedia).where(inArray(questionMedia.questionId, ids)) : [];
  const assetIds = [...new Set(media.map((m) => m.mediaAssetId))];
  const assets = assetIds.length ? await db.select().from(mediaAssets).where(inArray(mediaAssets.id, assetIds)) : [];
  const formatIds = [...new Set(current.flatMap((q) => (q.composedFormatId ? [q.composedFormatId] : [])))];
  const formats = formatIds.length ? await db.select().from(questionFormats).where(inArray(questionFormats.id, formatIds)) : [];
  return { questions: current, media, assets, formats };
}

