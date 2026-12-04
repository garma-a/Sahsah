import { eq } from "drizzle-orm";
import { isDeepStrictEqual } from "node:util";
import { roomPackSelections } from "../../database/schema/rooms.js";
import { groupBy, type CatalogService } from "../catalog/catalog.js";
import type { Contract } from "../contract.js";
import { written } from "../platform/invariant.js";
import { requireState } from "../platform/problem.js";
import type { Member, Tx } from "../platform/types.js";

type StoredSelection = typeof roomPackSelections.$inferSelect;

export async function resolveSelections(
  db: Tx,
  catalog: CatalogService,
  roomId: string,
  roster: Member[],
  now: Date,
  choices?: Contract<"Selection">[],
  creation?: { requireRepeatConsent: boolean },
) {
  const old = creation ? [] : await db.select().from(roomPackSelections)
    .where(eq(roomPackSelections.roomId, roomId)).orderBy(roomPackSelections.boardPosition);
  const requested = choices
    ? [...choices].sort((a, b) => a.boardPosition - b.boardPosition)
    : old.map((choice) => ({
        ...choice,
        observedRevision: String(choice.observedRevision),
        repeatConsentBasis: undefined,
      }));
  requireState(
    new Set(requested.map((choice) => choice.categoryId)).size === requested.length &&
      new Set(requested.map((choice) => choice.boardPosition)).size === requested.length,
    "INVALID_SELECTION",
    400,
  );
  if (!requested.length && !old.length) return false;

  const packs = await catalog.startableCandidates(db, requested.map((choice) => choice.categoryId));
  const eligibility = await catalog.eligibilities(db, packs, roster);
  const startable = groupBy(
    packs.filter((pack) => eligibility.get(pack.id)!.questions.length === 6),
    (pack) => pack.categoryId,
  );
  // The host-only catalog uses the account ID as the provisional seat and has no team.
  const initial = creation && requested.some((choice) => choice.repeatConsentBasis)
    ? await catalog.eligibilities(db, packs.filter((pack) =>
        requested.some((choice) => choice.packId === pack.id && choice.repeatConsentBasis)),
        roster.map((member) => ({ id: member.accountId!, accountId: member.accountId, lobbyTeamNumber: null })))
    : undefined;

  const resolved = requested.map((choice): StoredSelection => {
    const previous = old.find((row) => row.boardPosition === choice.boardPosition);
    const same = previous?.categoryId === choice.categoryId && previous.packId === choice.packId &&
      String(previous.observedRevision) === choice.observedRevision;
    const candidates = startable.get(choice.categoryId) ?? [];
    const current = candidates.find((pack) =>
      pack.id === choice.packId && String(pack.contentRevision) === choice.observedRevision);
    const currentEligibility = current && eligibility.get(current.id)!;
    const previousBasis = same ? previous.repeatConsentBasis?.toString("hex") : undefined;
    const priorConsent = currentEligibility && previousBasis === currentEligibility.basis
      ? previous?.repeatAcceptedAt
      : undefined;
    const newConsent = choice.repeatConsentBasis !== previousBasis ? choice.repeatConsentBasis : undefined;
    if (newConsent)
      requireState(currentEligibility &&
        newConsent === (creation ? initial?.get(choice.packId)?.basis : currentEligibility.basis),
        "REPEAT_BASIS_CHANGED");
    const consent = currentEligibility && !currentEligibility.fresh && (priorConsent || newConsent);
    const chosen = current && (currentEligibility?.fresh || consent)
      ? current
      : candidates.find((pack) => eligibility.get(pack.id)!.fresh) ?? current ?? candidates[0];
    // Keep the existing category and its recorded pack when staff have withdrawn every option.
    requireState(chosen || same, "SELECTION_CHANGED");
    const e = chosen && eligibility.get(chosen.id)!;
    const decision = !e ? "unavailable" : !e.fresh && !consent ? "repeat" : null;
    if (creation?.requireRepeatConsent && decision === "repeat")
      requireState(false, "REPEAT_CONSENT_REQUIRED", 409, { packId: chosen!.id, eligibilityBasis: e!.basis });
    const substituted = chosen && chosen.id !== choice.packId;
    return {
      roomId,
      boardPosition: choice.boardPosition,
      categoryId: choice.categoryId,
      packId: chosen?.id ?? choice.packId,
      observedRevision: chosen?.contentRevision ?? BigInt(choice.observedRevision),
      repeatConsentBasis: consent ? Buffer.from(currentEligibility!.basis, "hex") : null,
      repeatAcceptedAt: consent ? priorConsent ?? now.toISOString() : null,
      substitution: substituted ? (current ? "fresh" : "catalog") : same ? previous!.substitution : null,
      decision,
      eligibilityBasis: decision === "repeat" ? Buffer.from(e!.basis, "hex") : null,
    };
  });
  if (isDeepStrictEqual(old, resolved)) return false;
  await db.delete(roomPackSelections).where(eq(roomPackSelections.roomId, roomId));
  if (resolved.length)
    await written(db.insert(roomPackSelections).values(resolved).returning(), resolved.length, "ROOMPACKSELECTIONS_WRITE_COUNT");
  return true;
}
