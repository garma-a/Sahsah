import { AlarmClockOff } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Timer } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { playGameSound } from "@/lib/sound";
import { ANSWER_MS, useRemainingMs } from "@/lib/use-remaining-ms";
import { cn } from "@/lib/utils";

const LOW_MS = 10000;
const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** m:ss in Arabic-Indic digits; a partial second counts as a whole one, so zero appears only at the end. */
export function clock(remainingMs: number): string {
  const seconds = Math.ceil(Math.max(0, remainingMs) / 1000);
  return formatDigits(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
}

/**
 * The answering timer shows whole seconds inside a progress ring.
 * The digits darken in the last ten seconds, and the ring shows an icon at zero.
 */
export default function TimerDial({ timer, clockOffsetMs, note, soundQuestionKey }: { timer: Timer; clockOffsetMs: number; note?: string; soundQuestionKey?: string }) {
  const { state } = timer;
  const remainingMs = useRemainingMs(timer, clockOffsetMs);
  const over = state === "elapsed" || (state === "running" && remainingMs <= 0);
  const paused = state === "paused";
  const low = !over && !paused && state === "running" && remainingMs <= LOW_MS;
  const share = Math.min(1, Math.max(0, remainingMs / ANSWER_MS));
  const seconds = Math.ceil(Math.max(0, remainingMs) / 1000);
  // Each run of the clock (start, resume or restart) has its own deadline, so a restarted clock ticks again.
  const run = soundQuestionKey && timer.state === "running" ? `${soundQuestionKey}:${timer.deadlineAt}` : undefined;
  const lastRun = useRef<string | undefined>(undefined);

  useEffect(() => {
    const previousRun = lastRun.current;
    lastRun.current = run && !over ? run : undefined;
    if (!soundQuestionKey) return;
    if (low && run) playGameSound("tick", `${run}:tick:${seconds}`);
    if (over && previousRun?.startsWith(`${soundQuestionKey}:`)) playGameSound("time_up", `${previousRun}:time_up`);
  }, [low, over, run, seconds, soundQuestionKey]);

  return (
    <div className="flex items-center gap-3">
      <div
        role="timer"
        className={cn(
          "relative grid size-[5.625rem] shrink-0 place-items-center rounded-full border-4 border-navy shadow-chip short:size-[clamp(4rem,18dvh,5.625rem)]",
          over ? "animate-[beat_0.9s_ease-in-out_3] bg-red text-cream" : "bg-white text-navy",
        )}
      >
        <span className="sr-only" aria-live="off">
          الوقت المتبقي {clock(over ? 0 : remainingMs)}
        </span>
        {!over && (
          <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90">
            <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="7" className="stroke-navy/15" />
            <circle
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - share)}
              className={cn("transition-[stroke-dashoffset] duration-200 ease-linear", low ? "stroke-red-dark" : "stroke-red")}
            />
          </svg>
        )}
        {over ? (
          <AlarmClockOff aria-hidden className="relative size-10 lg:size-12 short:size-8" strokeWidth={2.5} />
        ) : (
          <div aria-hidden className={cn("relative flex flex-col items-center gap-1 font-sans font-extrabold leading-none short:gap-0.5", low && "text-red-dark")}>
            <span className="tabular text-4xl leading-none short:text-3xl">
              {formatDigits(seconds)}
            </span>
            <span className="text-xs leading-none short:text-[0.625rem]">ثانية</span>
          </div>
        )}
      </div>
      {/* Reserved height: the state label appears without pushing the question down. */}
      <div className="grid place-items-center empty:hidden">
        {over ? (
          <p className="animate-pop rounded-pill border-[3px] border-navy bg-red px-4 py-0.5 font-heading text-2xl leading-tight text-cream short:text-lg">الوقت خلص</p>
        ) : paused ? (
          <p className="rounded-pill border-[3px] border-navy bg-yellow px-4 py-0.5 font-heading text-2xl leading-tight text-navy short:text-lg">الوقت واقف</p>
        ) : note && state === "ready" ? (
          <p className="max-w-52 rounded-pill border-[3px] border-navy bg-yellow px-3 py-0.5 text-center font-heading text-lg leading-tight short:text-sm">{note}</p>
        ) : null}
      </div>
      {/* Announced once when the state changes, never every second. */}
      <p role="status" className="sr-only">
        {over ? "الوقت خلص" : paused ? "الوقت واقف" : ""}
      </p>
    </div>
  );
}
