import { Trophy } from "lucide-react";
import { teamTone } from "@/components/brand/tones";
import type { Team } from "@/lib/api/types";
import { teamPlayers, type RosterEntry } from "@/lib/roster";
import { formatDigits, formatScore } from "@/lib/format";
import { cn } from "@/lib/utils";

type ScoreboardProps = {
  teams: Team[];
  members: RosterEntry[];
  connected: ReadonlySet<string>;
  /** The host's game tools, at the end of the row. */
  tools?: React.ReactNode;
  /** The compact live-game scoreboard, beside the question or below the board. */
  rail?: boolean;
};

/**
 * Two compact team cards: the score is a large display-face number beside the team name, with the players
 * listed under it. There is deliberately no turn indicator.
 */
export default function Scoreboard({ teams, members, connected, tools, rail }: ScoreboardProps) {
  return (
    <section
      aria-labelledby="score-title"
      className={cn(
        rail
          ? "flex shrink-0 flex-col gap-2 rounded-card border-[3px] border-navy bg-navy p-2 text-cream ring-2 ring-cyan/75 shadow-chip short:gap-1 short:rounded-panel short:p-1 short:in-[.board-layout]:flex-row short:in-[.board-layout]:items-center"
          : "mt-4 flex shrink-0 flex-col gap-3 rounded-[1.4rem] border-4 border-navy bg-red p-3 text-white shadow-[0_8px_0_var(--color-navy)] sm:flex-row sm:items-center sm:gap-4 sm:p-3 compact:mt-3 compact:p-2 short:mt-3 short:gap-2 short:p-1.5 short:shadow-[0_5px_0_var(--color-navy)]",
      )}
    >
      <div className={cn("flex items-center gap-3", rail ? "justify-center gap-2 sr-only" : "sm:w-28 sm:flex-col sm:justify-center short:w-20 short:gap-1")}>
        <Trophy aria-hidden className={cn("size-8 text-yellow short:size-6", !rail && "sm:size-10")} strokeWidth={2.5} />
        <h2 id="score-title" className={cn("font-heading leading-none short:text-xl", rail ? "text-2xl" : "text-3xl")}>
          النتيجة
        </h2>
      </div>
      <div className={cn("grid flex-1 gap-2 short:gap-1", rail ? "grid-cols-1 in-[.board-layout]:grid-cols-2" : "grid-cols-2 gap-3")}>
        {teams.map((team) => {
          const tone = teamTone(team.number);
          const players = teamPlayers(team, members);
          return (
            <article
              key={team.number}
              aria-label={team.name}
              className="@container grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-panel border-[3px] border-navy bg-cream px-3 py-2 text-navy sm:px-4 short:gap-1 short:px-1.5 short:py-0.5"
            >
              <div className="min-w-0">
                <h3 className={cn("inline-block max-w-full rounded-pill [overflow-wrap:anywhere] border-[3px] border-navy px-3 pt-[0.65em] pb-0.5 align-middle font-poster text-xl leading-normal in-[.board-layout]:text-3xl short:px-1.5 short:pb-px short:text-sm", tone.fill)}>
                  {team.name}
                </h3>
                <ul aria-label={`لاعبين ${team.name}`} className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 short:mt-0.5 short:flex-nowrap short:gap-x-0.5">
                  {players.length === 0 && <li className="text-sm font-semibold short:truncate short:text-xs/tight">لسه مفيش لاعبين</li>}
                  {players.map((player) => (
                    <li key={player.id} className="flex max-w-full items-center gap-1 text-sm font-bold short:min-w-0 short:gap-0.5 short:text-xs/tight">
                      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", connected.has(player.id) ? "bg-green" : "bg-navy/40")} />
                      <span className="truncate">{player.displayName}</span>
                    </li>
                  ))}
                </ul>
                <span className="sr-only">{formatDigits(players.length)} لاعبين</span>
              </div>
              <p className="tabular flex flex-col items-center font-sans font-extrabold short:flex-row short:gap-0.5 short:rounded-lg short:bg-white short:px-1">
                <span className="sr-only">{formatScore(team.score)} نقطة</span>
                <span aria-hidden className="min-w-[1em] text-center whitespace-nowrap font-score text-[clamp(2.25rem,15cqw,3.25rem)] leading-none in-[.board-layout]:text-[clamp(2.5rem,15cqw,5rem)] short:text-[clamp(2rem,4.3vw,2.625rem)] short:leading-none">
                  {formatScore(team.score)}
                </span>
                <span aria-hidden className="mt-1 text-xs leading-none short:mt-0">
                  نقطة
                </span>
              </p>
            </article>
          );
        })}
      </div>
      {tools}
    </section>
  );
}
