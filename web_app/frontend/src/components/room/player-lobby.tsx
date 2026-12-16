"use client";

import ProfileAvatar from "@/components/brand/profile-avatar";
import { Check } from "lucide-react";
import { useState } from "react";
import { teamTone } from "@/components/brand/tones";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import NumberChip from "@/components/ui/number-chip";
import { type Auth } from "@/lib/api/client";
import { setReadiness, updateOwnMembership } from "@/lib/api/endpoints";
import { isConflict, messageOf } from "@/lib/api/errors";
import type { LobbyView, TeamNumber } from "@/lib/api/types";
import { useIntentKeys } from "@/lib/use-intent-keys";
import { cn } from "@/lib/utils";

type PlayerLobbyProps = {
  roomId: string;
  view: LobbyView;
  auth: Auth;
  membershipId: string;
  connected: ReadonlySet<string>;
  onRefresh: () => void;
};

/** The phone view of the lobby: pick a team, confirm Ready, and watch who else is in. */
export default function PlayerLobby({ roomId, view, auth, membershipId, connected, onRefresh }: PlayerLobbyProps) {
  const [busy, setBusy] = useState<"team" | "ready" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const intents = useIntentKeys();

  const me = view.members.find((m) => m.id === membershipId);
  const players = view.members.filter((m) => !m.host);
  const readyCount = players.filter((m) => m.ready).length;

  // Each intent keeps its own Idempotency-Key until it succeeds: a retry after a lost response is the same
  // operation. The signature names the intent and the versions it was made against.
  async function run(kind: "team" | "ready", signature: string, action: (operationId: string) => Promise<unknown>) {
    setBusy(kind);
    setProblem(null);
    try {
      await action(intents.key(signature));
      intents.done(signature);
    } catch (cause) {
      setProblem(messageOf(cause));
      // A stale version means someone changed the room: take the current projection and let them retry.
      if (isConflict(cause)) onRefresh();
    } finally {
      setBusy(null);
    }
  }

  if (!me) {
    return (
      <div role="status" className="card-sa7 m-auto p-8 text-center font-heading text-3xl">
        بنجهّز مكانك…
      </div>
    );
  }

  const pickTeam = (teamNumber: TeamNumber) =>
    run("team", `team:${teamNumber}:${me.memberVersion}:${view.readyGeneration}`, async (operationId) => {
      await updateOwnMembership(roomId, auth, operationId, {
        expectedMembershipVersion: me.memberVersion,
        expectedReadyGeneration: view.readyGeneration,
        teamNumber,
      });
      onRefresh();
    });

  const toggleReady = () =>
    run("ready", `ready:${!me.ready}:${me.memberVersion}:${view.readyGeneration}`, async (operationId) => {
      await setReadiness(roomId, auth, operationId, {
        expectedMembershipVersion: me.memberVersion,
        expectedReadyGeneration: view.readyGeneration,
        ready: !me.ready,
      });
      onRefresh();
    });

  return (
    // A phone held sideways has ~300px of height: the lobby turns into two columns (teams | greeting and ready)
    // with compact sizes, so everything fits one screen without scrolling.
    <div className="mx-auto grid w-full max-w-5xl flex-1 content-center items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] sm:grid-rows-[auto_auto] short:max-w-none short:gap-2 short:sm:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]">
      <section className="card-sa7 p-5 sm:col-start-2 sm:row-start-1 short:rounded-panel short:p-3">
        <h1 className="truncate font-heading text-4xl leading-tight short:text-2xl">أهلًا يا {me.displayName}</h1>
        {view.members.filter((member) => member.host && member.teamNumber === null).map((member) => (
          <p key={member.id} className="flex min-w-0 items-center gap-2 font-bold">
            <ProfileAvatar avatarKey={member.avatarKey} className="size-7" />
            <span className="truncate">{member.displayName}</span>
            <span className="text-xs">المضيف</span>
          </p>
        ))}
        <p className="mt-1 text-base font-medium short:mt-0 short:text-sm">اختار فريقك وبعدين اضغط جاهز.</p>
      </section>

      <section aria-label="الفريقين" className="grid grid-cols-2 gap-3 sm:col-start-1 sm:row-span-2 sm:row-start-1 short:gap-2">
        {[
          { number: 1 as const, name: view.teamOneName },
          { number: 2 as const, name: view.teamTwoName },
        ].map((team) => {
          const mine = me.teamNumber === team.number;
          const members = view.members.filter((m) => m.teamNumber === team.number);
          return (
            <div key={team.number} className={cn("min-w-0 rounded-card border-[3px] border-navy p-3 shadow-chip short:rounded-panel short:p-2", teamTone(team.number).fill)}>
              <button
                type="button"
                aria-pressed={mine}
                disabled={busy !== null}
                onClick={() => !mine && pickTeam(team.number)}
                className={cn(
                  "flex min-h-24 w-full flex-col items-center justify-center gap-1 rounded-panel border-[3px] border-navy px-2 py-3 font-heading text-2xl leading-tight transition-[transform,box-shadow] disabled:opacity-70 short:min-h-14 short:gap-0 short:rounded-xl short:border-[3px] short:py-1.5 short:text-xl",
                  mine
                    ? "bg-navy text-cream shadow-chip"
                    : "bg-white text-navy shadow-chip active:translate-y-0.5",
                )}
              >
                <span className="max-w-full truncate">{team.name}</span>
                <span className="flex items-center gap-1 text-sm font-sans font-bold">
                  {mine ? (
                    <>
                      <Check className="size-4" aria-hidden strokeWidth={3} /> فريقك
                    </>
                  ) : (
                    "انضم"
                  )}
                </span>
              </button>
              <ul aria-label={`لاعبين ${team.name}`} className="mt-3 space-y-1.5 short:mt-2 short:space-y-1">
                {members.map((member) => (
                  <li key={member.id} className="flex items-center gap-2 rounded-xl border-2 border-navy/80 bg-white px-3 py-1.5 text-base font-bold short:rounded-lg short:py-0.5 short:text-sm">
                    <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", !member.host && member.ready ? "bg-green" : connected.has(member.id) ? "bg-yellow" : "bg-navy/30")} />
                    <ProfileAvatar avatarKey={member.avatarKey} className="size-6" />
                    <span className="min-w-0 truncate">{member.displayName}</span>
                    {(member.host || member.ready) && (
                      <span className="ms-auto shrink-0 text-sm font-bold">{member.host ? "المضيف" : "جاهز"}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      <div className="card-sa7 relative space-y-3 p-4 sm:col-start-2 sm:row-start-2 short:space-y-2 short:rounded-panel short:p-2.5">
        {problem && <ErrorBanner>{problem}</ErrorBanner>}
        {me.teamNumber === null && <p className="text-center text-sm font-bold text-navy">اختار فريق الأول.</p>}
        <Button
          size="xl"
          variant={me.ready ? "cyan" : "default"}
          disabled={busy !== null || me.teamNumber === null}
          onClick={toggleReady}
          aria-pressed={me.ready}
          className={cn("w-full whitespace-normal px-4 text-xl short:h-12 short:text-lg", me.ready && "short:px-1 short:text-base")}
        >
          {me.ready ? "جاهز ✓ (اضغط عشان تلغي)" : "أنا جاهز"}
        </Button>
        <p role="status" className="flex flex-wrap items-center justify-center gap-x-2 text-center text-base font-bold text-navy short:text-sm">
          <NumberChip value={readyCount} />
          <span>من</span>
          <NumberChip value={players.length} />
          <span>جاهزين. المضيف هو اللي هيبدأ اللعبة.</span>
        </p>
      </div>
    </div>
  );
}
