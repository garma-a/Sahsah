"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { teamTone } from "@/components/brand/tones";
import Button from "@/components/ui/button";
import type { Team, TeamNumber } from "@/lib/api/types";
import { formatNumber, formatScore } from "@/lib/format";
import { useRadioGroup } from "@/lib/use-radio-group";
import { cn } from "@/lib/utils";

type Choice = TeamNumber | "none";

type AwardPanelProps = {
  teams: Team[];
  basePoints: number;
  suggestedPoints: number;
  stageSuggestions?: number[];
  busy: boolean;
  onResolve: (winner: TeamNumber | null, points: number | undefined) => void;
};

/** Select a team and one of the question's fixed amounts, then confirm the result. */
export default function AwardPanel({ teams, basePoints, suggestedPoints, stageSuggestions, busy, onResolve }: AwardPanelProps) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [pickedPoints, setPickedPoints] = useState<number | null>(null);
  const amounts = [...new Set([suggestedPoints, ...(stageSuggestions ?? []), basePoints])]
    .filter((amount) => amount <= basePoints)
    .sort((a, b) => b - a);
  const points = pickedPoints !== null && amounts.includes(pickedPoints) ? pickedPoints : Math.min(suggestedPoints, basePoints);
  const winner = typeof choice === "number" ? teams.find((team) => team.number === choice) : undefined;
  const teamRadio = useRadioGroup<Choice>([...teams.map((team) => team.number as TeamNumber), "none"], choice, setChoice);
  const pointsRadio = useRadioGroup(amounts, points, setPickedPoints);

  return (
    <section aria-labelledby="award-title" className="grid gap-3 short:gap-2">
      <h2 id="award-title" tabIndex={-1} className="focus:outline-none font-heading text-2xl leading-tight short:text-base">
        مين كسب السؤال؟
      </h2>

      <div role="radiogroup" aria-labelledby="award-title" className="grid grid-cols-2 gap-2 short:gap-1.5">
        {teams.map((team) => {
          const number = team.number as TeamNumber;
          const selected = choice === number;
          return (
            <button
              key={number}
              type="button"
              {...teamRadio(number)}
              disabled={busy}
              onClick={() => setChoice(number)}
              className={cn(
                "flex min-h-16 min-w-0 cursor-pointer flex-col items-center justify-center rounded-xl border-[3px] border-navy px-2 py-1 text-center shadow-chip short:min-h-11 short:px-1.5",
                teamTone(number).fill,
                selected && "ring-2 ring-red",
              )}
            >
              <span className="flex max-w-full items-center justify-center gap-1 font-heading text-lg leading-tight short:text-sm">
                {selected && <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} />}
                <span className="min-w-0 [overflow-wrap:anywhere]">{team.name}</span>
              </span>
              <span className="tabular text-sm leading-tight font-bold short:hidden">دلوقتي {formatScore(team.score)}</span>
            </button>
          );
        })}
        <button
          type="button"
          {...teamRadio("none")}
          disabled={busy}
          onClick={() => setChoice("none")}
          className={cn(
            "col-span-2 flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border-[3px] border-dashed border-navy bg-white px-2 font-extrabold short:min-h-8 short:text-sm",
            choice === "none" && "border-solid bg-yellow",
          )}
        >
          {choice === "none" && <Check aria-hidden className="size-4" strokeWidth={3} />}
          محدش كسب
        </button>
      </div>

      <div className="grid gap-2 short:gap-1">
        <h3 id="award-points-title" className="font-heading text-lg leading-tight short:text-sm">الفايز خد كام نقطة؟</h3>
        <div
          role="radiogroup"
          aria-labelledby="award-points-title"
          aria-disabled={!winner || busy}
          className="grid gap-1.5 short:grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] short:gap-1"
        >
          {amounts.map((amount) => (
            <button
              key={amount}
              type="button"
              {...pointsRadio(amount)}
              disabled={busy || !winner}
              onClick={() => setPickedPoints(amount)}
              className={cn(
                "tabular min-h-10 cursor-pointer rounded-xl border-[3px] border-navy px-1.5 py-0.5 text-lg leading-tight font-extrabold short:min-h-8 short:text-sm",
                winner && points === amount ? "bg-navy text-yellow shadow-[0_3px_0_var(--color-red)]" : "bg-white enabled:hover:bg-yellow",
                !winner && "opacity-60",
              )}
            >
              {formatNumber(amount)} نقطة
            </button>
          ))}
        </div>
      </div>

      <Button
        size="sm"
        disabled={busy || choice === null}
        aria-busy={busy || undefined}
        aria-describedby="award-summary"
        onClick={() => choice !== null && onResolve(winner ? (winner.number as TeamNumber) : null, winner ? points : undefined)}
        className="h-auto min-h-11 w-full rounded-xl whitespace-normal py-1.5 text-lg leading-tight motion-reduce:transition-none motion-reduce:active:translate-y-0 short:min-h-9 short:text-sm"
      >
        {busy ? "ثانية…" : "أكّد النتيجة"}
        <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} />
      </Button>
      <p id="award-summary" className="sr-only" aria-live="polite">
        {winner ? `ادّي ${formatNumber(points)} نقطة لـ«${winner.name}»` : choice === "none" ? "محدش كسب السؤال" : "اختار مين كسب الأول"}
      </p>
    </section>
  );
}
