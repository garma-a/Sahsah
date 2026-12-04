import { Controller, Get, Headers, Query, SerializeOptions, StandardSchemaSerializerInterceptor, UseFilters, UseInterceptors } from "@nestjs/common";
import { and, eq, gt, sql } from "drizzle-orm";
import { DatabaseService } from "../../database/database.module.js";
import * as s from "../../database/schema/index.js";
import { schemas, input, validator, type Contract } from "../contract.js";
import { loadPackContent, type PackContent } from "../catalog/pack-content.js";
import { answerView, hintStages, points, pointSettings, questionView, ref, settings, suggested, type QuestionSource } from "../games/content.js";
import { readSnapshot } from "../games/rules/composed-format.js";
import { questionContentIssues } from "../games/rules/question-content.js";
import { freshTime, iso } from "../platform/clock.js";
import { GameplayHttpInterceptor, PREVIEW_TOKEN_HEADER } from "../platform/http.js";
import { GameplayProblemFilter, requireState } from "../platform/problem.js";
import { GameplayRuntime } from "../platform/runtime.js";
import { packPreviewTokenHash } from "./token.js";

@Controller("v1")
@UseFilters(GameplayProblemFilter)
@UseInterceptors(GameplayHttpInterceptor, StandardSchemaSerializerInterceptor)
export class ContentPreviewController {
  constructor(private readonly database: DatabaseService, private readonly runtime: GameplayRuntime) {}

  @Get("content-previews")
  @SerializeOptions({ schema: schemas.ContentPreview })
  async get(@Headers(PREVIEW_TOKEN_HEADER) token: unknown, @Query() query: unknown) {
    input("ContentPreviewQuery", query);
    requireState(validator("ContentPreviewToken")(token), "PACK_PREVIEW_UNAVAILABLE", 404);

    const { grant, content, now } = await this.database.transaction(async (db) => {
      const [grant] = await db.select({
        packId: s.packPreviewGrants.packId,
        expiresAt: s.packPreviewGrants.expiresAt,
        packNumber: s.questionPacks.packNumber,
        categoryId: s.categories.id,
        name: s.categories.nameAr,
        coverKey: s.mediaAssets.storageKey,
      }).from(s.packPreviewGrants)
        .innerJoin(s.staffAccounts, and(eq(s.staffAccounts.id, s.packPreviewGrants.staffAccountId), eq(s.staffAccounts.isActive, true)))
        .innerJoin(s.questionPacks, eq(s.questionPacks.id, s.packPreviewGrants.packId))
        .innerJoin(s.categories, eq(s.categories.id, s.questionPacks.categoryId))
        .leftJoin(s.mediaAssets, and(eq(s.mediaAssets.id, s.categories.coverMediaAssetId), eq(s.mediaAssets.accessScope, "public")))
        .where(and(
          eq(s.packPreviewGrants.tokenHash, packPreviewTokenHash(token)),
          gt(s.packPreviewGrants.expiresAt, sql`clock_timestamp()`),
        ));
      requireState(grant, "PACK_PREVIEW_UNAVAILABLE", 404);
      const content = await loadPackContent(db, [grant.packId]);
      const now = await freshTime(db);
      requireState(Date.parse(grant.expiresAt) > now.getTime(), "PACK_PREVIEW_UNAVAILABLE", 404);
      return { grant, content, now };
    }, { consistentRead: true });

    const serverTime = now.toISOString();
    const slots = await Promise.all(Array.from({ length: 6 }, async (_, index) => {
      const questionPosition = index + 1;
      const basePoints = points(questionPosition);
      const source = content.questions.find((q) => q.slotNumber === questionPosition);
      const presentation = source ? await this.present(source, content, serverTime) : null;
      return { questionPosition, basePoints, question: presentation?.question ?? null, links: presentation?.links ?? [] };
    }));

    const covers = this.runtime.options.publicMediaBaseUrl;
    return {
      category: {
        id: grant.categoryId,
        name: grant.name,
        ...(covers && grant.coverKey ? { coverUrl: `${covers}/${grant.coverKey}` } : {}),
      },
      packNumber: grant.packNumber,
      slots: slots.map(({ links: _links, ...slot }) => slot),
      links: slots.flatMap(({ links }) => links),
      expiresAt: iso(grant.expiresAt),
      serverTime,
    };
  }

  private async present(source: PackContent["questions"][number], content: PackContent, now: string) {
    const media = content.media.filter((m) => m.questionId === source.id);
    const assets = content.assets.filter((a) => media.some((pin) => pin.mediaAssetId === a.id));
    const composed = readSnapshot(content.formats.find((f) => f.id === source.composedFormatId));
    // Drafts may contain text with required files or scoring still missing.
    if (questionContentIssues(source, media, assets, composed).length)
      return {
        question: { incomplete: true, format: source.format, prompt: source.promptAr, answer: source.answerAr },
        links: [],
      };

    const basePoints = points(source.slotNumber);
    const q: QuestionSource = {
      boardPosition: 1,
      questionPosition: source.slotNumber,
      basePoints,
      format: source.format,
      stageIndex: 0,
      memoryFirstHiddenAt: null,
      memoryImageVisible: false,
      contentSnapshot: {
        promptAr: source.promptAr,
        answerAr: source.answerAr,
        config: settings(source.format, {
          ...source.formatConfig,
          ...pointSettings(source.format, basePoints, media, composed?.stageKinds.length),
        }, basePoints, { requireCardToken: false }),
        ...(composed ? { composed } : {}),
      },
    };
    const pins = media.flatMap(({ mediaAssetId, mediaRole, variantNumber }) => {
      if (mediaRole === "source_image" || mediaRole === "source_audio") return [];
      const asset = assets.find((a) => a.id === mediaAssetId)!;
      return [{ mediaRole, variantNumber, asset, durationMs: asset.durationMs }];
    });
    const signer = this.runtime.options.signMedia;
    const links = await Promise.all(pins.map(async ({ asset, mediaRole, variantNumber }) => {
      requireState(signer, "MEDIA_UNAVAILABLE", 503);
      return {
        ref: ref(q, mediaRole, variantNumber),
        ...(await signer({ provider: asset.storageProvider, namespace: asset.storageNamespace, key: asset.storageKey })),
        contentType: asset.contentType!,
        byteSize: String(asset.byteSize),
        ...(asset.durationMs !== null ? { durationMs: asset.durationMs } : {}),
        ...(asset.widthPx !== null ? { width: asset.widthPx } : {}),
        ...(asset.heightPx !== null ? { height: asset.heightPx } : {}),
      };
    }));
    const charadesUrl = source.format === "CHARADES"
      ? links.find((link) => link.ref.role === "prompt_image")?.url
      : undefined;
    const step = (kind: Contract<"ContentPreviewStep">["kind"]) => ({
      kind,
      question: questionView(q, pins, true, "ar", charadesUrl),
      suggestedPoints: suggested(q),
    });
    const steps: (ReturnType<typeof step> & { answer?: ReturnType<typeof answerView> })[] = [step("question")];
    for (let index = 1; index < hintStages(q); index++) {
      q.stageIndex = index;
      steps.push(step(source.format === "IMAGE_CLUES" ? "clue" : "hint"));
    }
    if (source.format === "IMAGE_MEMORY") {
      q.memoryImageVisible = true;
      steps.push(step("memory_show"));
      q.memoryImageVisible = false;
      q.memoryFirstHiddenAt = now;
      steps.push(step("memory_hide"));
    }
    steps.push({ ...step("answer"), answer: answerView(q, pins, true, "ar") });
    return { question: { steps }, links };
  }
}
