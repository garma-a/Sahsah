import type { createPackPreview } from "./content/preview.js";
import type { PageHandler } from "adminjs";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import type { SahsahDatabase } from "../database/connection.js";
import { auditActions, AuditFilterError, listAudit } from "./audit.js";
import { LIMITS as MEDIA_LIMITS } from "./content/inspect.js";
import { ContentError, type ContentService } from "./content/service.js";
import type { ImportService } from "./content/import-service.js";
import type { CommerceService } from "./commerce/service.js";
import { EXPORT_ROW_LIMIT } from "./exports/download.js";
import { dislikedQuestions, incompleteDrafts } from "./home/lists.js";
import type { MessagesService } from "./messages/service.js";
import type { PlayersService } from "./players/service.js";
import type { PublicSiteService } from "./public-site/service.js";
import { MAX_STAFF_EMAIL_LENGTH, StaffError, type StaffService } from "./staff-service.js";

const SINGLE_FILE_BYTES = 26 * 1024 * 1024;
type Reply = Pick<import("express").Response, "status" | "setHeader">;
type UploadedFile = { path: string; size: number };
type PageRequest = {
  method?: string;
  query?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  files?: { file?: UploadedFile };
  session?: { id?: string };
  sessionID?: string;
};
type Context = { currentAdmin?: { id?: string } };
const EDITOR_PAGE_SLUGS = ["about", "faq"] as const;
const isEditorPageSlug = (value: unknown) => EDITOR_PAGE_SLUGS.some((slug) => slug === value);

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const uuid = (value: unknown) => {
  const candidate = text(value);
  return /^[0-9a-f-]{36}$/.test(candidate) ? candidate : randomUUID();
};

const categoryFields = (body: Record<string, unknown>) => ({
  nameAr: body.nameAr,
  nameFranco: body.nameFranco,
  descriptionAr: body.descriptionAr,
  descriptionFranco: body.descriptionFranco,
  sectionId: body.sectionId,
});

const formatFields = (body: Record<string, unknown>) => ({
  nameEn: body.nameEn,
  labelAr: body.labelAr,
  baseKind: body.baseKind,
  stageKinds: body.stageKinds,
  answerKind: body.answerKind,
  showPrompt: body.showPrompt,
});

/** The multipart middleware wrote the file to a temporary path; read it once and remove it. */
async function readUpload(file: UploadedFile, maxBytes = SINGLE_FILE_BYTES) {
  try {
    // The multipart limit allows a bulk-import ZIP; single files stay small enough to hold in memory.
    if (file.size > maxBytes) throw new ContentError("file_too_large", 413);
    return await readFile(file.path);
  } finally {
    await rm(file.path, { force: true });
  }
}

function refuse(response: Reply, error: unknown) {
  if (error instanceof StaffError) {
    response.status(error.status);
    return { error: error.code, ...(error instanceof ContentError && error.issues ? { issues: error.issues } : {}) };
  }
  if (error instanceof AuditFilterError) {
    response.status(400);
    return { error: "invalid_filter" };
  }
  throw error;
}

/** Page access shared by the AdminJS HTML entry point and the data handlers (ADR 0027). */
export function requirePageAccess(staff: StaffService, actorId: string | undefined, page: string, view?: unknown) {
  switch (page) {
    case "staff":
      return staff.requireSuperAdmin(actorId);
    case "players":
    case "shop":
    case "exports":
    case "audit-log":
      return staff.requireAdmin(actorId);
    case "public-site":
      if (text(view) === "settings") return staff.requireAdmin(actorId);
      break;
  }
  return staff.requireStaff(actorId);
}

export function buildPages(staff: StaffService, db: () => SahsahDatabase, content: ContentService, imports: ImportService, players: PlayersService, commerce: CommerceService, messages: MessagesService, publicSite: PublicSiteService, components: { PublicSitePage: string; MessagesPage: string; ShopPage: string; AuditLog: string; StaffPage: string; ContentPage: string; PlayersPage: string; ExportsPage: string }, previewPack: (intent: Parameters<typeof createPackPreview>[2]) => ReturnType<typeof createPackPreview>, websiteBaseUrl: string) {
  const staffPage: PageHandler = async (request, response, context) => {
    const req = request as unknown as PageRequest, actorId = (context as Context).currentAdmin?.id;
    try {
      // Checked against the database on every call; the sidebar entry is only a convenience.
      await requirePageAccess(staff, actorId, "staff");
      if (req.method?.toUpperCase() !== "POST") return { staff: await staff.list(), me: actorId, maxEmailLength: MAX_STAFF_EMAIL_LENGTH };
      const body = req.payload ?? {}, requestKey = uuid(body.requestKey);
      const base = { actorId: actorId!, requestKey };
      switch (body.op) {
        case "create":
          return await staff.create({ ...base, email: body.email, role: body.role });
        case "deactivate":
        case "reactivate":
          return await staff.setActive({ ...base, targetId: body.id, active: body.op === "reactivate" });
        case "role":
          return await staff.changeRole({ ...base, targetId: body.id, role: body.role });
        case "reset-password":
          return await staff.resetPassword({ ...base, targetId: body.id, currentSessionId: req.sessionID ?? req.session?.id });
        default:
          throw new StaffError("unknown_operation");
      }
    } catch (error) {
      return refuse(response as unknown as Reply, error);
    }
  };

  const contentPage: PageHandler = async (request, response, context) => {
    const req = request as unknown as PageRequest, actorId = (context as Context).currentAdmin?.id;
    try {
      // Every staff role manages content (ADR 0027).
      await staff.requireStaff(actorId);
      if (req.method?.toUpperCase() !== "POST") {
        const query = req.query ?? {};
        switch (text(query.view) || "home") {
          case "category":
            return await content.category(query.id, query.cursor);
          case "pack":
            return await content.pack(query.id);
          case "formats":
            return await content.formats.list();
          case "import":
            return await imports.choices(query.id);
          case "import-template":
            return await imports.template(query.format);
          case "import-brief":
            return await imports.brief(query.id);
          // The lists behind the Home "needs attention" counts.
          case "drafts":
            return await incompleteDrafts(db(), text(query.cursor));
          case "disliked":
            return await dislikedQuestions(db(), text(query.cursor));
          default:
            return await content.home({ section: text(query.section), status: text(query.status), cursor: text(query.cursor) });
        }
      }
      const body = req.payload ?? {}, requestKey = uuid(body.requestKey);
      const base = { actorId: actorId!, requestKey };
      // AdminJS merges fields and files into the payload. Only the parser's files have trusted paths.
      const file = req.files?.file;
      const bytes = async () => (file ? await readUpload(file) : undefined);
      switch (body.op) {
        case "section.create":
          return await content.createSection({ ...base, nameAr: body.nameAr, nameFranco: body.nameFranco });
        case "section.rename":
          return await content.renameSection({ ...base, sectionId: body.id, nameAr: body.nameAr, nameFranco: body.nameFranco });
        case "section.move":
          return await content.moveSection({ ...base, sectionId: body.id, direction: body.direction });
        case "category.create":
          return await content.createCategory({ ...base, ...categoryFields(body) });
        case "category.update":
          return await content.updateCategory({ ...base, categoryId: body.id, ...categoryFields(body) });
        case "category.move":
          return await content.moveCategory({ ...base, categoryId: body.id, direction: body.direction });
        case "category.archive":
        case "category.unarchive":
          return await content.setCategoryArchived({ ...base, categoryId: body.id, archived: body.op === "category.archive" });
        case "category.cover":
          return await content.uploadCover({ ...base, categoryId: body.id, body: await bytes() });
        case "pack.create":
          return await content.createPack({ ...base, categoryId: body.categoryId });
        case "pack.preview":
          (response as unknown as Reply).setHeader("Cache-Control", "private, no-store");
          return await previewPack({ ...base, packId: body.id });
        case "pack.publish":
          return await content.publishPack({ ...base, packId: body.id });
        case "pack.unpublish":
          return await content.unpublishPack({ ...base, packId: body.id });
        case "pack.delete":
          return await content.deletePack({ ...base, packId: body.id });
        case "pack.archive":
        case "pack.unarchive":
          return await content.setPackArchived({ ...base, packId: body.id, archived: body.op === "pack.archive" });
        case "format.create":
          return await content.formats.create({ ...base, ...formatFields(body) });
        case "format.update":
          return await content.formats.update({ ...base, ...formatFields(body), formatId: body.id });
        case "format.archive":
        case "format.unarchive":
          return await content.formats.setArchived({ ...base, formatId: body.id, archived: body.op === "format.archive" });
        case "question.save":
          return await content.saveQuestion({ ...base, packId: body.packId, slot: body.slot, mode: body.mode, questionId: body.questionId, format: body.format, composedFormatId: body.composedFormatId, promptAr: body.promptAr, promptFranco: body.promptFranco, answerAr: body.answerAr, answerFranco: body.answerFranco, config: body.config, media: body.media, confirmPublicEdit: body.confirmPublicEdit });
        case "question.retire":
          return await content.retireQuestion({ ...base, packId: body.packId, slot: body.slot, questionId: body.questionId });
        case "import.check":
          // The dry run: stages the ZIP and reports; nothing is written to the database or storage.
          try {
            return await imports.check({ actorId: actorId!, sessionId: req.sessionID ?? req.session?.id ?? "", categoryId: body.categoryId, file });
          } catch (error) {
            if (file) await rm(file.path, { force: true });
            throw error;
          }
        case "import.run":
          return await imports.run({ ...base, sessionId: req.sessionID ?? req.session?.id ?? "", id: body.id });
        case "media.upload":
          return await content.uploadQuestionMedia({ ...base, purpose: body.purpose, body: await bytes() });
        default:
          throw new StaffError("unknown_operation");
      }
    } catch (error) {
      return refuse(response as unknown as Reply, error);
    }
  };

  const playersPage: PageHandler = async (request, response, context) => {
    const req = request as unknown as PageRequest, actorId = (context as Context).currentAdmin?.id;
    try {
      await requirePageAccess(staff, actorId, "players");
      if (req.method?.toUpperCase() !== "POST") {
        const query = req.query ?? {};
        switch (text(query.view) || "list") {
          case "account":
            return await players.account(query.id, text(query.cursor));
          case "bulk":
            return { grants: await players.recentGrants() };
          case "deletions":
            return await players.deletionRequests(text(query.cursor));
          default:
            return await players.list({ q: text(query.q), state: text(query.state), banned: text(query.banned), flagged: text(query.flagged), cursor: text(query.cursor) });
        }
      }
      const body = req.payload ?? {}, requestKey = uuid(body.requestKey);
      const base = { actorId: actorId!, requestKey };
      switch (body.op) {
        case "credit":
          return await players.credit({ ...base, accountId: body.id, quantity: body.quantity, reason: body.reason });
        case "ban":
          return await players.ban({ ...base, accountId: body.id, reason: body.reason });
        case "unban":
          return await players.unban({ ...base, accountId: body.id, reason: body.reason });
        case "flag.add":
          return await players.addFlag({ ...base, accountId: body.id, note: body.note });
        case "flag.resolve":
          return await players.resolveFlag({ ...base, flagId: body.id });
        case "bulk.preview":
          return await players.preview({ target: body.target, phones: body.phones });
        case "bulk.grant":
          return await players.bulkGrant({ ...base, target: body.target, phones: body.phones, quantity: body.quantity, reason: body.reason });
        case "bulk.resume":
          return await players.resumeGrant(body.id);
        default:
          throw new StaffError("unknown_operation");
      }
    } catch (error) {
      return refuse(response as unknown as Reply, error);
    }
  };

  const shopPage: PageHandler = async (request, response, context) => {
    const req = request as unknown as PageRequest, actorId = (context as Context).currentAdmin?.id;
    try {
      await requirePageAccess(staff, actorId, "shop");
      if (req.method?.toUpperCase() !== "POST") {
        const query = req.query ?? {};
        switch (text(query.view) || "pricing") {
          case "promotions":
            // The website origin lets the page build each code's /tokens?code= link.
            return { ...(await commerce.promotions({ status: text(query.status), cursor: text(query.cursor) })), websiteBaseUrl };
          case "orders":
            return { ...(await commerce.orders({ status: text(query.status), settlement: text(query.settlement), channel: text(query.channel), promo: text(query.promo), from: text(query.from), to: text(query.to), phone: text(query.phone), cursor: text(query.cursor) })), anyOrder: await commerce.anyOrder() };
          case "order":
            return await commerce.order(query.id);
          case "reviews":
            return await commerce.reviews({ state: text(query.state), cursor: text(query.cursor) });
          case "review":
            return await commerce.review(query.id);
          case "products":
            return await commerce.storeProducts();
          default:
            return await commerce.pricing();
        }
      }
      const body = req.payload ?? {}, requestKey = uuid(body.requestKey);
      const base = { actorId: actorId!, requestKey };
      switch (body.op) {
        case "pricing.save":
          return await commerce.savePricing({ ...base, expectedVersion: body.expectedVersion, baseUnitPriceMinor: body.baseUnitPriceMinor, giftDiscountBps: body.giftDiscountBps, tiers: body.tiers, bundles: body.bundles });
        case "promo.create":
          return await commerce.createPromotion({ ...base, kind: body.kind, code: body.code, discountBps: body.discountBps, bundle: body.bundle, startsAt: body.startsAt, endsAt: body.endsAt, maximumRedemptions: body.maximumRedemptions, perBuyerLimit: body.perBuyerLimit });
        case "promo.update":
          return await commerce.updatePromotion({ ...base, promotionId: body.id, code: body.code, discountBps: body.discountBps, bundle: body.bundle, startsAt: body.startsAt, endsAt: body.endsAt, maximumRedemptions: body.maximumRedemptions, perBuyerLimit: body.perBuyerLimit });
        case "promo.activate":
        case "promo.deactivate":
          return await commerce.setPromotionActive({ ...base, promotionId: body.id, active: body.op === "promo.activate" });
        case "promo.delete":
          return await commerce.deletePromotion({ ...base, promotionId: body.id });
        case "review.resolve":
          return await commerce.markReviewed({ ...base, caseId: body.id, note: body.note });
        default:
          throw new StaffError("unknown_operation");
      }
    } catch (error) {
      return refuse(response as unknown as Reply, error);
    }
  };

  const messagesPage: PageHandler = async (request, response, context) => {
    const req = request as unknown as PageRequest, actorId = (context as Context).currentAdmin?.id;
    try {
      // Every staff role answers messages (ADR 0027).
      await staff.requireStaff(actorId);
      if (req.method?.toUpperCase() !== "POST") {
        const query = req.query ?? {};
        if (text(query.view) === "message") return await messages.detail(query.id);
        return await messages.list({ state: text(query.state), kind: text(query.kind), cursor: text(query.cursor) });
      }
      const body = req.payload ?? {}, requestKey = uuid(body.requestKey);
      const base = { actorId: actorId!, requestKey };
      switch (body.op) {
        case "reply":
          return await messages.reply({ ...base, contactId: body.id, body: body.body });
        case "reply.external":
          return await messages.markReplied({ ...base, contactId: body.id, note: body.note });
        case "close":
        case "reopen":
          return await messages.setClosed({ ...base, contactId: body.id, closed: body.op === "close" });
        default:
          throw new StaffError("unknown_operation");
      }
    } catch (error) {
      return refuse(response as unknown as Reply, error);
    }
  };

  const publicSitePage: PageHandler = async (request, response, context) => {
    const req = request as unknown as PageRequest, actorId = (context as Context).currentAdmin?.id;
    try {
      const isWrite = req.method?.toUpperCase() === "POST", query = req.query ?? {};
      const actor = await requirePageAccess(staff, actorId, "public-site", isWrite ? undefined : query.view);
      const isEditor = actor.role === "editor";
      if (!isWrite) {
        const analyticsUrl = isEditor ? null : publicSite.analyticsUrl ?? null;
        switch (text(query.view) || "announcements") {
          case "promo-posters":
            return { ...(await publicSite.promoPosters.list(text(query.cursor))), analyticsUrl };
          case "pages":
            return { ...(await publicSite.pages(isEditor ? EDITOR_PAGE_SLUGS : undefined)), analyticsUrl };
          case "settings":
            return { ...(await publicSite.settings()), analyticsUrl };
          default:
            return { ...(await publicSite.announcements({ status: text(query.status), cursor: text(query.cursor) })), analyticsUrl };
        }
      }
      const body = req.payload ?? {}, requestKey = uuid(body.requestKey);
      const base = { actorId: actorId!, requestKey };
      switch (body.op) {
        case "promo_poster.create":
        case "promo_poster.update": {
          const file = req.files?.file;
          const image = file ? await readUpload(file, MEDIA_LIMITS.imageBytes) : undefined;
          return await publicSite.promoPosters.save(base, body.op === "promo_poster.create" ? "create" : "update", body, image);
        }
        case "promo_poster.activate":
          return await publicSite.promoPosters.change(base, body.id, "activate");
        case "promo_poster.deactivate":
          return await publicSite.promoPosters.change(base, body.id, "deactivate");
        case "promo_poster.delete":
          return await publicSite.promoPosters.change(base, body.id, "delete");
        case "announcement.create":
          return await publicSite.createAnnouncement({ ...base, fields: body });
        case "announcement.update":
          return await publicSite.updateAnnouncement({ ...base, announcementId: body.id, fields: body });
        case "announcement.activate":
        case "announcement.deactivate":
          return await publicSite.setAnnouncementActive({ ...base, announcementId: body.id, active: body.op === "announcement.activate" });
        case "announcement.delete":
          return await publicSite.deleteAnnouncement({ ...base, announcementId: body.id });
        case "page.save":
          if (isEditor && !isEditorPageSlug(body.slug)) throw new StaffError("forbidden", 403);
          return await publicSite.savePage({ ...base, slug: body.slug, content: body.content });
        case "page.publish":
        case "page.unpublish":
          if (isEditor && !isEditorPageSlug(body.slug)) throw new StaffError("forbidden", 403);
          return await publicSite.setPagePublished({ ...base, slug: body.slug, published: body.op === "page.publish" });
        case "settings.save":
          if (isEditor) throw new StaffError("forbidden", 403);
          return await publicSite.saveSettings({ ...base, fields: body });
        case "logo.upload": {
          const file = req.files?.file;
          if (isEditor) {
            if (file) await rm(file.path, { force: true });
            throw new StaffError("forbidden", 403);
          }
          return await publicSite.uploadLogo({ ...base, body: file ? await readUpload(file) : undefined });
        }
        case "logo.remove":
          if (isEditor) throw new StaffError("forbidden", 403);
          return await publicSite.removeLogo(base);
        default:
          throw new StaffError("unknown_operation");
      }
    } catch (error) {
      return refuse(response as unknown as Reply, error);
    }
  };

  const auditPage: PageHandler = async (request, response, context) => {
    const query = (request as unknown as PageRequest).query ?? {};
    try {
      await requirePageAccess(staff, (context as Context).currentAdmin?.id, "audit-log");
      const [page, accounts, actions] = await Promise.all([
        listAudit(db(), { staffId: text(query.staff) || undefined, action: text(query.action) || undefined, cursor: text(query.cursor) || undefined }),
        staff.list(),
        auditActions(db()),
      ]);
      return { ...page, staff: accounts.map(({ id, email }) => ({ id, email })), actions };
    } catch (error) {
      return refuse(response as unknown as Reply, error);
    }
  };

  const exportsPage: PageHandler = async (_request, response, context) => {
    try {
      await requirePageAccess(staff, (context as Context).currentAdmin?.id, "exports");
      return { rowLimit: EXPORT_ROW_LIMIT };
    } catch (error) {
      return refuse(response as unknown as Reply, error);
    }
  };

  return {
    "public-site": { component: components.PublicSitePage, icon: "Globe", handler: publicSitePage },
    content: { component: components.ContentPage, icon: "Folder", handler: contentPage },
    messages: { component: components.MessagesPage, icon: "Mail", handler: messagesPage },
    shop: { component: components.ShopPage, icon: "ShoppingCart", handler: shopPage },
    players: { component: components.PlayersPage, icon: "User", handler: playersPage },
    exports: { component: components.ExportsPage, icon: "Download", handler: exportsPage },
    "audit-log": { component: components.AuditLog, icon: "List", handler: auditPage },
    staff: { component: components.StaffPage, icon: "Users", handler: staffPage },
  };
}
