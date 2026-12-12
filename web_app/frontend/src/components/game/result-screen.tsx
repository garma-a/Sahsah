"use client";

import { Crown, Handshake } from "lucide-react";
import { useEffect } from "react";
import Bulbs from "@/components/brand/bulbs";
import Cover from "@/components/brand/cover";
import { teamTone } from "@/components/brand/tones";
import Confetti from "@/components/game/confetti";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import type { Category, CategoryResult, ResultTeam, ResultView } from "@/lib/api/types";
import { formatDigits, formatNumber, formatScore } from "@/lib/format";
import { teamPlayers, type RosterEntry } from "@/lib/roster";
import { playGameSound } from "@/lib/sound";
import { cn } from "@/lib/utils";

type ResultScreenProps = {
  view: ResultView;
  catalog: ReadonlyMap<string, { category: Category; index: number }>;
  /** Lobby roster, used only when the result carries no team players (an older API). */
  roster: RosterEntry[];
  isHost: boolean;
  busy: boolean;
  error: string | null;
  onPlayAgain: () => void;
};

const endNote: Record<string, string> = {
  completed: "خلصت كل الأسئلة الـ ٣٦",
  host_ended: "المضيف أنهى اللعبة بدري",
  host_left: "المضيف خرج من اللعبة",
  idle_timeout: "اللعبة اتقفلت عشان محدش لمس فيها",
  platform_failure: "اللعبة وقفت بسبب مشكلة عندنا",
};

/** The finished game: who won, both teams with their players, how each category went, and the way back to the lobby. */
export default function ResultScreen({ view, catalog, roster, isHost, busy, error, onPlayAgain }: ResultScreenProps) {
  const { result } = view;
  const { gameId, status } = result;
  useEffect(() => {
    if (isHost && status === "finished") playGameSound("win", `${gameId}:result:win`);
  }, [gameId, isHost, status]);

  const teams = [...result.teams].sort((a, b) => a.number - b.number);
  const winner = teams.find((t) => t.number === result.winningTeamNumber);
  const categories = [...result.categories].sort((a, b) => a.boardPosition - b.boardPosition);

  return (
    <section aria-labelledby="result-title" className="flex flex-1 flex-col justify-center pb-2 short:pb-0">
      <div className="relative isolate grid gap-5 overflow-hidden rounded-card border-4 border-navy bg-red px-10 pt-9 pb-10 text-cream shadow-card short:gap-2 short:rounded-panel short:px-4 short:pt-3 short:pb-3 short:shadow-chip">
        {winner && <Confetti />}
        <Bulbs className="absolute inset-x-0 top-0 h-[22px] [background-position:center] short:h-3" />
        <Bulbs orientation="vertical" className="absolute inset-y-0 start-0 w-[22px] [background-position:center] short:w-3" />
        <Bulbs orientation="vertical" className="absolute inset-y-0 end-0 w-[22px] [background-position:center] short:w-3" />
        <Bulbs className="absolute inset-x-0 bottom-0 h-[22px] [background-position:center] short:h-3" />

        <div className="grid items-center gap-6 sm:grid-cols-2 lg:gap-12 short:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] short:gap-4">
          <div className="min-w-0">
            <header className="flex flex-col items-center gap-2 text-center short:gap-0.5">
              <h1 id="result-title" tabIndex={-1} className="sr-only focus:outline-none">
                نتيجة اللعبة
              </h1>
              {winner && <p className="font-sans text-xl leading-tight font-extrabold short:text-sm">الفايز هو</p>}
              <p className="flex max-w-full items-center justify-center gap-2 font-heading text-5xl leading-tight text-cream [overflow-wrap:anywhere] [text-shadow:0_3px_0_var(--color-navy)] lg:text-7xl short:text-2xl">
                {winner ? (
                  <>
                    <Crown aria-hidden className="size-10 shrink-0 fill-yellow text-navy lg:size-14 short:size-7" strokeWidth={2.5} />
                    <span className="min-w-0 pt-[0.65em] font-poster leading-normal">{winner.name}</span>
                  </>
                ) : (
                  <>
                    <Handshake aria-hidden className="size-9 shrink-0 short:size-6" strokeWidth={2.5} />
                    <span>تعادل</span>
                  </>
                )}
              </p>
            </header>

            <ul className="mt-4 grid grid-cols-2 items-end gap-3 border-b-[5px] border-navy short:mt-1.5 short:gap-2 short:border-b-[3px]">
              {teams.map((team) => (
                <TeamCard key={team.number} team={team} won={team.number === result.winningTeamNumber} ranked={winner !== undefined} roster={roster} />
              ))}
            </ul>
          </div>
          <div className="card-sa7 min-w-0 p-4 short:rounded-panel short:border-[3px] short:p-2 short:shadow-chip">
            <h2 className="mb-3 text-center font-heading text-3xl leading-tight short:mb-1 short:text-xl">نتيجة الفئات</h2>
            <ul className="grid grid-cols-3 justify-items-center gap-x-2 gap-y-3 short:gap-y-1.5">
              {categories.map((category) => (
                <CategoryRow key={category.boardPosition} category={category} teams={teams} cover={catalog.get(category.categoryId)} />
              ))}
            </ul>
          </div>
        </div>

        {error && <ErrorBanner>{error}</ErrorBanner>}
        <div className="relative flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:grid sm:grid-cols-[1fr_auto_1fr] short:gap-x-2">
          <p className="rounded-pill border-2 border-cream px-3 py-0.5 text-center text-sm leading-snug font-extrabold text-cream sm:justify-self-start short:px-2 short:text-xs">{endNote[result.endReason] ?? "اللعبة خلصت"}</p>
          {isHost ? (
            <Button variant="yellow" size="xl" disabled={busy} aria-busy={busy || undefined} onClick={onPlayAgain} className="border-[5px] px-12 text-3xl shadow-card short:h-13 short:border-[3px] short:px-7 short:text-xl short:shadow-chip">
              {busy ? "ثانية…" : "نلعب تاني"}
            </Button>
          ) : (
            <p className="rounded-pill border-2 border-cream bg-navy px-4 py-1 text-center font-heading text-xl text-cream short:text-base">المضيف هيرجّعكم للوبي لما يحب يلعب تاني</p>
          )}
        </div>
      </div>
    </section>
  );
}

function TeamCard({ team, won, ranked, roster }: { team: ResultTeam; won: boolean; ranked: boolean; roster: RosterEntry[] }) {
  const tone = teamTone(team.number);
  const players = teamPlayers(team, roster);
  const adjustment = Number(team.manualAdjustmentTotal);
  return (
    <li className={cn("flex min-w-0 flex-col", won && "order-first")}>
      <ul aria-label={`لاعبين ${team.name}`} className="mb-2 flex flex-wrap justify-center gap-1 short:mb-1.5">
        {players.length === 0 && <li className="text-sm font-semibold short:text-xs">مفيش لاعبين</li>}
        {players.map((player) => (
          <li key={player.id} className="max-w-full break-words rounded-pill border-2 border-navy bg-white px-2 py-0.5 text-sm font-bold text-navy short:px-1.5 short:py-0 short:text-xs/tight">
            {player.displayName}
          </li>
        ))}
      </ul>
      <div className={cn("grid content-center justify-items-center gap-1.5 rounded-t-panel border-[3px] border-b-0 border-navy p-3 text-center text-navy short:gap-1 short:p-2", ranked ? won ? "min-h-48 bg-cyan short:min-h-28" : "min-h-36 bg-yellow short:min-h-20" : cn("min-h-36 short:min-h-20", tone.fill))}>
        <h2 className="max-w-full rounded-pill border-[3px] border-navy px-2.5 pt-[0.65em] pb-0.5 font-poster text-xl leading-normal [overflow-wrap:anywhere] short:text-base">{team.name}</h2>
        <p className="tabular flex flex-col items-center gap-1 font-sans font-extrabold short:gap-0.5">
          <span className="sr-only">{formatScore(team.score)} نقطة</span>
          <span aria-hidden className="font-score text-6xl leading-none short:text-3xl">{formatScore(team.score)}</span>
          <span aria-hidden className="text-xs leading-none">نقطة</span>
        </p>
        {ranked && (
          <p className="rounded-pill bg-navy px-2.5 py-0.5 text-sm leading-tight font-extrabold text-cream short:text-xs">
            المركز {formatDigits(won ? 1 : 2)}
          </p>
        )}
        {adjustment !== 0 && Number.isFinite(adjustment) && (
          <p className="tabular text-sm leading-snug font-semibold text-navy short:text-xs">
            من الأسئلة {formatNumber(team.questionAwardTotal)}، وتصحيح من المضيف: {adjustment > 0 ? "زيادة" : "نقص"}{" "}
            {formatNumber(Math.abs(adjustment))}
          </p>
        )}
      </div>
    </li>
  );
}

function CategoryRow({ category, teams, cover }: { category: CategoryResult; teams: ResultTeam[]; cover?: { category: Category; index: number } }) {
  const winner = teams.find((t) => t.number === category.winningTeamNumber);
  return (
    <li className="flex w-full min-w-0 flex-col items-center gap-1 text-center short:grid short:grid-cols-[3.25rem_minmax(0,1fr)] short:gap-x-1.5 short:gap-y-0.5">
      <Cover
        src={cover?.category.coverUrl}
        name={category.name}
        tone={cover?.index ?? category.boardPosition}
        className="max-w-24 shadow-chip short:row-span-2 short:max-w-[3.25rem] short:[&_p]:text-[0.625rem]"
        sizes="(max-height: 560px) 40px, 96px"
        eager
      />
      <p className={cn("max-w-full rounded-pill border-2 border-navy px-2 py-0.5 text-sm leading-tight font-extrabold [overflow-wrap:anywhere] short:justify-self-center short:px-1 short:py-0 short:text-xs", winner ? teamTone(winner.number).fill : "bg-cream text-navy")}>
        {winner ? `كسبها ${winner.name}` : category.resolvedCount === 0 ? "محدش لعب فيها" : "تعادل"}
      </p>
      <div className="flex flex-col items-center gap-1 short:flex-row short:flex-wrap short:justify-center short:gap-x-1 short:gap-y-0.5">
        <p className="tabular flex items-center justify-center gap-1 text-sm leading-tight font-extrabold short:gap-0.5 short:text-xs" dir="rtl">
          <span className={cn("rounded-pill border border-navy px-1.5 short:px-1", teamTone(1).fill)}>{formatNumber(category.teamOneAwardPoints)}</span>
          <span className={cn("rounded-pill border border-navy px-1.5 short:px-1", teamTone(2).fill)}>{formatNumber(category.teamTwoAwardPoints)}</span>
        </p>
        <p className="text-xs leading-tight font-extrabold text-navy">اتلعب {formatDigits(category.resolvedCount)} من ٦</p>
      </div>
    </li>
  );
}
