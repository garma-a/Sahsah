"use client";

import { Check, Clock } from "lucide-react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import ProfileAvatar from "@/components/brand/profile-avatar";
import Poster from "@/components/home/poster";
import Icon from "@/components/brand/icon";
import Cover from "@/components/brand/cover";
import { teamTone } from "@/components/brand/tones";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import { ApiError, type Auth } from "@/lib/api/client";
import { firstPack, removeMember, resolveRoomSetup, saveRoomSetup, startGame } from "@/lib/api/endpoints";
import { isConflict, messageOf } from "@/lib/api/errors";
import type { Category, Invitation, LobbySelection, LobbyView, Selection } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { refreshAccount } from "@/lib/player-identity";
import { useIntentKeys } from "@/lib/use-intent-keys";
import { useIdentityApi } from "@/providers/game-store-provider";
import { cn } from "@/lib/utils";

type HostLobbyProps = {
  roomId: string;
  view: LobbyView;
  roomVersion: string;
  auth: Auth;
  categories: ReadonlyMap<string, { category: Category; index: number }>;
  catalog: { status: "loading" | "error" | "ready"; retry: () => void };
  invitation: Invitation | null;
  invitationError: string | null;
  /** Present when the room code ran out and the host can issue a new one. */
  renewal: { onRenew: () => void; busy: boolean; error: string | null } | null;
  connected: ReadonlySet<string>;
  onRefresh: () => void;
};

export default function HostLobby({ roomId, view, roomVersion, auth, categories, catalog, connected, onRefresh, invitation, invitationError, renewal }: HostLobbyProps) {
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | ApiError | null>(null);
  const needsTokens = problem instanceof ApiError && problem.code === "INSUFFICIENT_TOKENS";
  const problemText = problem instanceof ApiError ? messageOf(problem) : problem;
  const [editing, setEditing] = useState<LobbySelection | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedVersion, setSavedVersion] = useState<string | null>(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; step: "confirm" | "busy" } | null>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const pickerTitle = useRef<HTMLHeadingElement>(null);
  const intents = useIntentKeys();
  const identity = useIdentityApi();

  const players = view.members.filter((m) => !m.host);
  const waiting = players.filter((m) => !m.ready);
  const decisions = view.selections.filter((selection) => selection.decision);
  const selectionsByPosition = view.selections.slice().sort((a, b) => a.boardPosition - b.boardPosition);
  const refreshing = savedVersion !== null && BigInt(savedVersion) > BigInt(roomVersion);
  const busy = starting || saving || refreshing;
  const canStart = waiting.length === 0 && decisions.length === 0 && view.selections.length === 6 && !needsRefresh;

  useEffect(() => {
    if (removing?.step !== "confirm") return;
    const timer = setTimeout(() => setRemoving(null), 5000);
    return () => clearTimeout(timer);
  }, [removing]);

  useEffect(() => {
    if (editing && picker.current?.open) pickerTitle.current?.focus();
  }, [editing]);

  function openCategoryPicker(selection: LobbySelection | null) {
    setProblem(null);
    setEditing(selection);
    picker.current?.showModal();
  }

  async function resolve() {
    const signature = `resolve:${roomVersion}`;
    setNeedsRefresh(true);
    const receipt = await resolveRoomSetup(roomId, auth, intents.key(signature), roomVersion);
    intents.done(signature);
    setNeedsRefresh(false);
    setSavedVersion(receipt.roomVersion ?? null);
    onRefresh();
  }

  async function remove(memberId: string) {
    if (removing?.id !== memberId) {
      setRemoving({ id: memberId, step: "confirm" });
      return;
    }
    setRemoving({ id: memberId, step: "busy" });
    setProblem(null);
    const signature = `remove:${memberId}:${roomVersion}`;
    try {
      await removeMember(roomId, memberId, auth, intents.key(signature), roomVersion);
      intents.done(signature);
      onRefresh();
    } catch (cause) {
      setProblem(messageOf(cause));
      if (isConflict(cause)) onRefresh();
    } finally {
      setRemoving(null);
    }
  }

  async function refreshSelections() {
    setSaving(true);
    setProblem(null);
    try {
      if (refreshing) onRefresh();
      else await resolve();
    } catch (cause) {
      setProblem(messageOf(cause));
      if (isConflict(cause)) onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function start() {
    setStarting(true);
    setProblem(null);
    const signature = `start:${roomVersion}:${view.readyGeneration}`;
    try {
      await startGame(roomId, auth, intents.key(signature), {
        expectedRoomVersion: roomVersion,
        expectedReadyGeneration: view.readyGeneration,
      });
      intents.done(signature);
      onRefresh();
      void refreshAccount(identity);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "INSUFFICIENT_TOKENS") {
        setProblem(cause);
        void refreshAccount(identity);
      } else if (cause instanceof ApiError && ["SELECTION_CHANGED", "REPEAT_CONSENT_REQUIRED"].includes(cause.code)) {
        intents.done(signature);
        try {
          await resolve();
        } catch (refreshError) {
          setProblem(messageOf(refreshError));
          onRefresh();
        }
      } else {
        setProblem(messageOf(cause));
        if (isConflict(cause)) onRefresh();
      }
    } finally {
      setStarting(false);
    }
  }

  async function changeSelection(position: LobbySelection, category?: Category) {
    setSaving(true);
    setProblem(null);
    try {
      let replacement: Selection;
      if (category) {
        const pack = await firstPack(category.id, auth, { freshOnly: true, roomId })
          ?? await firstPack(category.id, auth, { roomId });
        if (!pack) {
          setProblem(`مفيش أسئلة جاهزة في ${category.name}.`);
          return;
        }
        replacement = {
          boardPosition: position.boardPosition, categoryId: category.id,
          packId: pack.id, observedRevision: pack.contentRevision,
        };
      } else {
        replacement = {
          boardPosition: position.boardPosition, categoryId: position.categoryId,
          packId: position.packId, observedRevision: position.observedRevision,
          repeatConsentBasis: position.eligibilityBasis,
        };
      }
      const selections = view.selections.map(({ boardPosition, categoryId, packId, observedRevision }) =>
        boardPosition === position.boardPosition ? replacement : { boardPosition, categoryId, packId, observedRevision });
      const body = {
        expectedRoomVersion: roomVersion, teamOneName: view.teamOneName, teamTwoName: view.teamTwoName,
        hostTeamNumber: view.members.find((member) => member.host)?.teamNumber ?? null, selections,
      };
      const signature = `setup:${JSON.stringify(body)}`;
      const receipt = await saveRoomSetup(roomId, auth, intents.key(signature), body);
      intents.done(signature);
      setSavedVersion(receipt.roomVersion ?? null);
      picker.current?.close();
      onRefresh();
    } catch (cause) {
      if (cause instanceof ApiError && ["SELECTION_CHANGED", "REPEAT_BASIS_CHANGED"].includes(cause.code)) {
        try {
          await resolve();
          picker.current?.close();
        } catch (refreshError) {
          setProblem(messageOf(refreshError));
          onRefresh();
        }
      } else {
        setProblem(messageOf(cause));
        if (isConflict(cause)) onRefresh();
      }
    } finally {
      setSaving(false);
    }
  }

  async function copyLink() {
    if (!invitation) return;
    try {
      await navigator.clipboard.writeText(invitation.joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setProblem("مقدرناش ننسخ الرابط. انسخه من الكود.");
    }
  }

  const substituted = selectionsByPosition.filter((selection) => selection.substitution).length;
  const code = invitation?.code ?? "";
  const joinHost = invitation ? new URL(invitation.joinUrl).host : "";

  return (
    <div className="grid flex-1 content-center gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:items-center lg:gap-6 short:gap-3">
      {/* Invitation: code and QR, readable from across the room. */}
      <section aria-labelledby="invite-title" className="card-sa7 flex flex-col items-center justify-center gap-3 px-5 py-6 text-center short:grid short:grid-cols-[auto_minmax(0,1fr)] short:justify-items-center short:gap-x-2 short:gap-y-1 short:rounded-panel short:p-2">
        <h2 id="invite-title" className="font-heading text-3xl leading-tight sm:text-4xl short:col-span-2 short:text-lg">
          ادخلوا بالكود أو امسحوا الـQR
        </h2>
        {invitation ? (
          <>
            {/* The QR scales with its column (never wider than drawn), so it is never cropped. */}
            <div className="w-full max-w-[16rem] rounded-panel border-4 border-navy bg-white p-2 shadow-chip [&_svg]:block [&_svg]:h-auto [&_svg]:w-full short:row-span-3 short:max-w-24 short:border-[3px] short:p-1">
              <QRCodeSVG value={invitation.joinUrl} size={240} level="M" marginSize={1} fgColor="#02011E" bgColor="#FFFFFF" role="img" title="كود QR للانضمام للغرفة" />
            </div>
            <p className="text-base font-extrabold short:text-xs" dir="ltr">
              {joinHost}/join
            </p>
            <p id="room-code" className="tabular select-all rounded-panel border-[3px] border-navy bg-yellow px-4 pb-1 font-extrabold text-6xl leading-tight tracking-[0.1em] shadow-chip short:text-3xl">
              <span className="sr-only">كود الغرفة {formatDigits(code).split("").join(" ")}</span>
              <span aria-hidden dir="ltr">{formatDigits(code)}</span>
            </p>
            <Button variant="outline" size="sm" className="mt-1 short:px-3 short:text-sm" onClick={copyLink}>
              {copied ? <Check className="size-5" aria-hidden /> : <Icon name="copy" className="size-5" />}
              {copied ? "اتنسخ" : "انسخ الرابط"}
            </Button>
          </>
        ) : (
          <div className="my-3 flex size-52 flex-col items-center justify-center gap-3 rounded-panel border-[3px] border-dashed border-navy/50 bg-cream p-3 text-center text-base font-bold short:col-span-2 short:size-auto short:min-h-28 short:gap-1.5 short:text-sm">
            <p role="status">{renewal?.error ?? invitationError ?? "بنجهّز الكود…"}</p>
            {renewal && (
              <Button size="sm" onClick={renewal.onRenew} disabled={renewal.busy} className="short:px-3 short:text-sm">
                {renewal.busy ? "ثانية…" : "كود جديد"}
              </Button>
            )}
          </div>
        )}
        <div className="flex w-full flex-col items-center gap-2 border-t-2 border-navy/15 pt-3 short:col-span-2 short:gap-1 short:pt-1.5">
          <p role="status" className="text-center text-base font-extrabold leading-snug short:text-xs">
            {decisions.length > 0 ? "راجع الفئات اللي محتاجة اختيار قبل ما تبدأ."
              : needsRefresh || refreshing ? "بنحتاج نحدّث الفئات قبل ما تبدأ."
              : view.selections.length !== 6 ? "لازم تختار ست فئات قبل ما تبدأ."
              : players.length === 0
              ? "لسه محدش دخل. استنى اللاعبين أو ابدأ."
              : waiting.length > 0
                ? waiting.length === 1 ? "لسه لاعب واحد مش جاهز" : waiting.length === 2 ? "لسه لاعبين اتنين مش جاهزين" : `لسه ${formatDigits(waiting.length)} لاعبين مش جاهزين`
                : "كله جاهز. يلا نبدأ!"}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" onClick={start} disabled={!canStart || busy} className="short:h-11 short:border-4 short:px-4 short:text-lg short:shadow-cta-sm">
              {busy ? "ثانية…" : "ابدأ اللعبة"}
            </Button>
            <Button variant="outline" size="sm" disabled={busy || selectionsByPosition.length === 0} onClick={() => openCategoryPicker(null)}>
              رجوع للفئات
            </Button>
          </div>
          {(needsRefresh || refreshing || decisions.length > 0) && (
            <Button variant="outline" size="sm" disabled={starting || saving} onClick={refreshSelections}>حدّث الفئات</Button>
          )}
          {needsTokens ? (
            <div className="flex w-full flex-wrap items-center justify-center gap-2 rounded-panel border-[3px] border-navy bg-yellow p-2 text-navy shadow-chip">
              <p role="alert" className="text-lg font-extrabold short:text-base">{problemText}</p>
              <Button asChild variant="dark" size="sm"><Link href="/tokens">هات توكنز</Link></Button>
            </div>
          ) : problemText && <ErrorBanner className="w-full">{problemText}</ErrorBanner>}
        </div>
      </section>

      <div className="flex min-w-0 flex-col gap-4 short:gap-2.5">
        {/* The six categories chosen for this game. */}
        <section aria-label="فئات اللعبة" className="rounded-card border-4 border-cyan bg-navy p-4 text-cream ring-4 ring-navy short:rounded-panel short:p-2">
          <div className="mb-2 flex items-center justify-between gap-2 short:mb-1">
            <h2 className="font-poster text-3xl leading-normal short:text-xl">فئات اللعبة</h2>
            {/* Short phones: one line here instead of the same note under every poster. */}
            {substituted > 0 && (
              <p aria-hidden className="hidden text-xs font-bold short:block">
                اتغيرت الباقة في {substituted === 1 ? "فئة واحدة" : substituted === 2 ? "فئتين" : `${formatDigits(substituted)} فئات`}
              </p>
            )}
          </div>
          <ol className="grid grid-cols-3 justify-items-center gap-3 short:grid-cols-6 short:gap-1.5">
            {selectionsByPosition.map((selection, i) => {
              const entry = categories.get(selection.categoryId);
              return (
                <li key={selection.boardPosition} className="w-full min-w-0 max-w-[7.25rem] short:relative short:max-w-[4.5rem]">
                  <Cover colorFrame src={entry?.category.coverUrl} name={entry?.category.name ?? selection.categoryName ?? "فئة"} tone={entry?.index ?? i} sizes="(max-height: 560px) 84px, 116px" eager />
                  {selection.substitution && (
                    <p className="mt-1 text-xs font-bold leading-snug short:sr-only">{selection.substitution === "fresh"
                      ? "اتغيرت الباقة لواحدة محدش شاف أسئلتها."
                      : "اتغيرت الباقة عشان الاختيار القديم اتغيّر."}</p>
                  )}
                </li>
              );
            })}
          </ol>
          {decisions.map((selection) => (
            <div key={selection.boardPosition} className="mt-3 flex flex-wrap items-center gap-2 rounded-panel border-2 border-navy bg-yellow p-2 text-navy">
              <p className="me-auto text-sm font-bold">
                {categories.get(selection.categoryId)?.category.name ?? selection.categoryName ?? "الفئة"} · {selection.decision === "repeat"
                  ? "في لاعبين ممكن يكونوا شافوا أسئلة من الفئة دي قبل كده"
                  : "مفيش أسئلة جاهزة في الفئة دي."}
              </p>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => openCategoryPicker(selection)}>غيّر الفئة</Button>
              {selection.decision === "repeat" && selection.eligibilityBasis && (
                <Button variant="dark" size="sm" disabled={busy} onClick={() => changeSelection(selection)}>كمّل بيها</Button>
              )}
            </div>
          ))}
        </section>

        {view.members.filter((member) => member.host && member.teamNumber === null).map((member) => (
          <div key={member.id} className="flex w-fit max-w-full items-center gap-2 rounded-pill border-[3px] border-navy bg-cream px-2 py-0.5 font-bold shadow-chip">
            <ProfileAvatar avatarKey={member.avatarKey} className="size-8 short:size-6" />
            <span className="truncate">{member.displayName}</span>
            <span className="text-xs">المضيف</span>
          </div>
        ))}

        {/* Teams with joined players. */}
        <section aria-label="الفريقين">
          <div className="grid grid-cols-2 gap-3 short:gap-2">
            {[
              { number: 1, name: view.teamOneName },
              { number: 2, name: view.teamTwoName },
            ].map((team) => {
              const members = view.members.filter((m) => m.teamNumber === team.number);
              return (
                <article key={team.number} className={cn("min-w-0 rounded-panel border-[3px] border-navy p-3 shadow-chip short:p-1.5", teamTone(team.number).fill)}>
                  <h3 className="truncate px-1 pt-[0.65em] font-poster text-3xl leading-normal short:text-lg">{team.name}</h3>
                  <ul aria-label={`لاعبين ${team.name}`} className="mt-2 grid gap-1.5 lg:grid-cols-2 short:mt-1 short:grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] short:gap-1">
                    {members.length === 0 && (
                      <li className="col-span-full rounded-pill border-2 border-dashed border-navy/55 px-3 py-1 text-sm font-bold short:px-1.5 short:text-xs">
                        مستنيين أول لاعب
                      </li>
                    )}
                    {members.map((member) => (
                      <li key={member.id} className="flex min-w-0 flex-col gap-1 rounded-panel border-2 border-navy bg-white px-2 py-1 short:px-1 short:py-0.5">
                        <span className="flex min-w-0 items-center gap-1">
                          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", connected.has(member.id) ? "bg-green" : "bg-navy/30")} />
                          <ProfileAvatar avatarKey={member.avatarKey} className="size-6" />
                          <span className="truncate text-sm font-bold short:text-xs">{member.displayName}</span>
                        </span>
                        {/* Status and action sit below the name, so a narrow card never squeezes the name away. */}
                        {member.host ? <span className="text-xs font-bold">المضيف</span> : (
                          <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                            <span className={cn("flex shrink-0 items-center gap-0.5 rounded-pill px-1.5 py-0.5 text-xs font-bold short:px-0.5", member.ready ? "bg-green text-navy" : "bg-navy/10 text-navy")}>
                              {member.ready ? <Check className="size-3" aria-hidden strokeWidth={3} /> : <Clock className="size-3" aria-hidden />}
                              {member.ready ? "جاهز" : "مستنيينه"}
                            </span>
                            <button type="button" disabled={busy || removing?.step === "busy"} onClick={() => remove(member.id)}
                              aria-label={removing?.id === member.id ? `متأكد؟ شيل ${member.displayName}` : `شيل ${member.displayName} من الغرفة`}
                              className={cn("flex min-h-7 short:min-h-9 short:min-w-12 min-w-0 cursor-pointer items-center justify-center rounded-pill border-2 px-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50",
                                removing?.id === member.id ? "w-full border-navy bg-yellow text-navy" : "border-navy/30 text-navy/70")}>
                              <span className="truncate">{removing?.id === member.id ? `متأكد؟ شيل ${member.displayName}` : "شيل"}</span>
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>
      </div>
      <dialog ref={picker} onClose={() => setEditing(null)} aria-labelledby="category-picker-title"
        className="card-sa7 m-auto max-h-[90dvh] w-[min(92vw,44rem)] overscroll-contain p-4 text-navy backdrop:bg-navy/70 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 ref={pickerTitle} id="category-picker-title" tabIndex={-1} className="font-heading text-3xl">
            {editing ? "اختار فئة تانية" : "اختار الفئة اللي عايز تغيّرها"}
          </h2>
          <Button variant="outline" size="sm" onClick={() => picker.current?.close()}>رجوع</Button>
        </div>
        {catalog.status !== "ready" ? (
          catalog.status === "loading" ? <p role="status" className="px-2 pb-3 font-bold">بنحمّل الفئات…</p> : (
            <div className="flex flex-wrap items-center gap-3 px-2 pb-3">
              <ErrorBanner className="w-full">مقدرناش نحمّل الفئات.</ErrorBanner>
              <Button variant="outline" size="sm" onClick={catalog.retry}>جرّب تاني</Button>
            </div>
          )
        ) : editing ? (
          <>
            {problemText && <ErrorBanner className="mb-4">{problemText}</ErrorBanner>}
            {busy && <p role="status" className="mb-4 font-bold">بنراجع الفئات…</p>}
            <div className="grid grid-cols-3 gap-4 px-2 pb-3 sm:grid-cols-5">
              {Array.from(categories.values(), ({ category, index }) => {
                const onBoard = view.selections.some((selection) => selection.categoryId === category.id);
                return <Poster key={category.id} category={category} toneIndex={index} colorFrame
                  selected={onBoard} full={false} disabled={busy || onBoard}
                  onToggle={(next) => changeSelection(editing, next)} />;
              })}
            </div>
          </>
        ) : (
          <div className="flex flex-wrap gap-3 px-2 pb-3">
            {selectionsByPosition.map((selection) => (
              <Button key={selection.boardPosition} variant="outline" size="sm" disabled={busy} onClick={() => setEditing(selection)}>
                {categories.get(selection.categoryId)?.category.name ?? selection.categoryName ?? `الفئة ${formatDigits(selection.boardPosition)}`}
              </Button>
            ))}
          </div>
        )}
      </dialog>
    </div>
  );
}
