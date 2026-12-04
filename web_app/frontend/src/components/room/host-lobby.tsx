"use client";

import { Check, Clock } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import Icon from "@/components/brand/icon";
import Cover from "@/components/brand/cover";
import { teamTone, toneAt } from "@/components/brand/tones";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import { type Auth } from "@/lib/api/client";
import { getInvitation, startGame } from "@/lib/api/endpoints";
import { isConflict, messageOf } from "@/lib/api/errors";
import type { Category, Invitation, LobbyView } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { useIntentKeys } from "@/lib/use-intent-keys";
import { cn } from "@/lib/utils";

type HostLobbyProps = {
  roomId: string;
  view: LobbyView;
  roomVersion: string;
  auth: Auth;
  categories: ReadonlyMap<string, { category: Category; index: number }>;
  connected: ReadonlySet<string>;
  onRefresh: () => void;
};

export default function HostLobby({ roomId, view, roomVersion, auth, categories, connected, onRefresh }: HostLobbyProps) {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [invitationError, setInvitationError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const intents = useIntentKeys();

  const credential = "credential" in auth ? auth.credential : null;
  const getToken = "getToken" in auth ? auth.getToken : null;
  const controlSecret = auth.kind === "host" ? auth.controlSecret : null;
  const generation = auth.kind === "host" ? auth.generation : null;
  useEffect(() => {
    if ((!credential && !getToken) || !controlSecret || !generation) return;
    const proof = getToken ? { getToken } : { credential: credential! };
    const controller = new AbortController();
    getInvitation(roomId, { kind: "host", ...proof, controlSecret, generation })
      .then((next) => {
        if (!controller.signal.aborted) setInvitation(next);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setInvitationError(messageOf(cause, "تعذّر تحميل الكود."));
      });
    return () => controller.abort();
  }, [roomId, credential, getToken, controlSecret, generation, view.readyGeneration]);

  const players = view.members.filter((m) => !m.host);
  const waiting = players.filter((m) => !m.ready);
  const canStart = waiting.length === 0;

  async function start() {
    setStarting(true);
    setProblem(null);
    // The same intent keeps the same key, so a lost response retries the same start instead of a second one.
    const signature = `start:${roomVersion}:${view.readyGeneration}`;
    try {
      await startGame(roomId, auth, intents.key(signature), {
        expectedRoomVersion: roomVersion,
        expectedReadyGeneration: view.readyGeneration,
      });
      intents.done(signature);
      onRefresh();
    } catch (cause) {
      setProblem(messageOf(cause));
      if (isConflict(cause)) onRefresh();
    } finally {
      setStarting(false);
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
          <div role={invitationError ? "alert" : "status"} className="my-3 flex size-52 items-center justify-center rounded-panel border-[3px] border-dashed border-navy/50 bg-cream p-3 text-base font-bold short:col-span-2 short:size-28 short:text-sm">
            {invitationError ?? "بنجهّز الكود…"}
          </div>
        )}
        <div className="flex w-full flex-col items-center gap-2 border-t-2 border-navy/15 pt-3 short:col-span-2 short:gap-1 short:pt-1.5">
          <p role="status" className="text-center text-base font-extrabold leading-snug short:text-xs">
            {players.length === 0
              ? "لسه محدش دخل. استنى اللاعبين أو ابدأ."
              : waiting.length > 0
                ? `لسه ${formatDigits(waiting.length)} من اللاعبين مش جاهزين`
                : "كله جاهز. يلا نبدأ!"}
          </p>
          <Button size="lg" onClick={start} disabled={!canStart || starting} className="short:h-11 short:border-4 short:px-4 short:text-lg short:shadow-cta-sm">
            {starting ? "ثانية…" : "ابدأ اللعبة"}
          </Button>
          {problem && (
            <ErrorBanner className="w-full">{problem}</ErrorBanner>
          )}
        </div>
      </section>

      <div className="flex min-w-0 flex-col gap-4 short:gap-2.5">
        {/* The six categories chosen for this game. */}
        <section aria-label="فئات اللعبة" className="rounded-card border-4 border-cyan bg-navy p-4 text-cream ring-4 ring-navy short:rounded-panel short:p-2">
          <h2 className="mb-2 font-heading text-3xl leading-tight short:mb-1 short:text-xl">فئات اللعبة</h2>
          <ol className="grid grid-cols-3 justify-items-center gap-3 short:grid-cols-6 short:gap-1.5">
            {view.selections
              .slice()
              .sort((a, b) => a.boardPosition - b.boardPosition)
              .map((selection, i) => {
                const entry = categories.get(selection.categoryId);
                return (
                  <li key={selection.boardPosition} className="w-full min-w-0 max-w-[7.25rem] short:max-w-[5.25rem]">
                    <div className={cn("border-[3px] bg-cream", toneAt(entry?.index ?? i).border.replace("border-logo-blue", "border-navy"))}>
                      <Cover src={entry?.category.coverUrl} name={entry?.category.name ?? "فئة"} tone={entry?.index ?? i} sizes="(max-height: 560px) 84px, 116px" eager />
                    </div>
                  </li>
                );
              })}
          </ol>
        </section>

        {/* Teams with joined players. */}
        <section aria-label="الفريقين">
          <div className="grid grid-cols-2 gap-3 short:gap-2">
            {[
              { number: 1, name: view.teamOneName },
              { number: 2, name: view.teamTwoName },
            ].map((team) => {
              const members = players.filter((m) => m.teamNumber === team.number);
              return (
                <article key={team.number} className={cn("min-w-0 rounded-panel border-[3px] border-navy p-3 shadow-chip short:p-1.5", teamTone(team.number).fill)}>
                  <h3 className="truncate px-1 font-heading text-3xl leading-tight short:text-lg">{team.name}</h3>
                  <ul aria-label={`لاعبين ${team.name}`} className="mt-2 grid gap-1.5 lg:grid-cols-2 short:mt-1 short:grid-cols-2 short:gap-1">
                    {members.length === 0 && (
                      <li className="col-span-full rounded-pill border-2 border-dashed border-navy/55 px-3 py-1 text-sm font-bold short:px-1.5 short:text-xs">
                        مستنيين أول لاعب
                      </li>
                    )}
                    {members.map((member) => (
                      <li key={member.id} className="flex min-w-0 items-center justify-between gap-1 rounded-pill border-2 border-navy bg-white px-2 py-1 short:px-1 short:py-0.5">
                        <span className="flex min-w-0 items-center gap-1">
                          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", connected.has(member.id) ? "bg-green" : "bg-navy/30")} />
                          <span className="truncate text-sm font-bold short:text-xs">{member.displayName}</span>
                        </span>
                        <span className={cn("flex shrink-0 items-center gap-0.5 rounded-pill px-1.5 py-0.5 text-xs font-bold short:px-0.5", member.ready ? "bg-green text-navy" : "bg-navy/10 text-navy")}>
                          {member.ready ? <Check className="size-3" aria-hidden strokeWidth={3} /> : <Clock className="size-3" aria-hidden />}
                          {member.ready ? "جاهز" : "مستنيينه"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
