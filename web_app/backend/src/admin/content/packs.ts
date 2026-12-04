import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { SahsahDatabase } from "../../database/connection.js";
import { gameQuestions, questions } from "../../database/schema/index.js";
import { questionContentIssues, type ContentIssue } from "../../gameplay/games/rules/question-content.js";

import type { PackContent } from "../../gameplay/catalog/pack-content.js";

export type PackIssue = ContentIssue & { slot: number };

/** Problems that keep one pack from being published or started, per slot. Empty means it is playable. */
export function packIssues(content: PackContent, packId: string): PackIssue[] {
  const issues: PackIssue[] = [];
  const mine = content.questions.filter((q) => q.packId === packId);
  for (let slot = 1; slot <= 6; slot++) {
    const question = mine.find((q) => q.slotNumber === slot);
    if (!question) {
      issues.push({ slot, code: "missing_question", message: "This slot has no question yet." });
      continue;
    }
    const pins = content.media.filter((m) => m.questionId === question.id);
    const files = content.assets.filter((a) => pins.some((p) => p.mediaAssetId === a.id));
    const row = content.formats.find((f) => f.id === question.composedFormatId);
    const composed = row && { code: row.code, nameEn: row.nameEn, labelAr: row.labelAr, baseKind: row.baseKind as "text", stageKinds: row.stageKinds as ("image" | "audio")[], answerKind: row.answerKind as "none", showPrompt: row.showPrompt };
    for (const issue of questionContentIssues(question, pins, files, composed)) issues.push({ ...issue, slot });
  }
  return issues;
}

/** Played, liked and disliked counts per question, from the games that copied it. Uses game_questions_source_history. */
export async function questionStats(db: SahsahDatabase, questionIds: string[]) {
  if (!questionIds.length) return new Map<string, { played: number; likes: number; dislikes: number }>();
  const rows = await db
    .select({
      id: gameQuestions.sourceQuestionId,
      played: sql<number>`count(*) FILTER (WHERE ${gameQuestions.firstOpenedAt} IS NOT NULL)::int`,
      likes: sql<number>`count(*) FILTER (WHERE ${gameQuestions.feedbackVote} = 'like')::int`,
      dislikes: sql<number>`count(*) FILTER (WHERE ${gameQuestions.feedbackVote} = 'dislike')::int`,
    })
    .from(gameQuestions)
    .where(inArray(gameQuestions.sourceQuestionId, questionIds))
    .groupBy(gameQuestions.sourceQuestionId);
  return new Map(rows.map((r) => [r.id, r]));
}

export async function retiredQuestions(db: SahsahDatabase, packId: string) {
  return db
    .select({ id: questions.id, slot: questions.slotNumber, format: questions.format, promptAr: questions.promptAr, retiredAt: questions.retiredAt })
    .from(questions)
    .where(and(eq(questions.packId, packId), isNotNull(questions.retiredAt)))
    .orderBy(questions.slotNumber, questions.id)
    .limit(60);
}

