"use client";

import { Flag, PencilLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { teamTone } from "@/components/brand/tones";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import Input from "@/components/ui/input";
import type { Team, TeamNumber } from "@/lib/api/types";
import { formatNumber, toLatinDigits } from "@/lib/format";
import { useRadioGroup } from "@/lib/use-radio-group";
import { cn } from "@/lib/utils";

const MAX_TOTAL = 1_000_000;

type HostToolsProps = {
  teams: Team[];
  busy: boolean;
  /** Resolves to an error message, or null once the score is corrected. */
  onAdjust?: (team: TeamNumber, targetTotal: string) => Promise<string | null>;
  onEnd: () => void;
};

/**
 * The host's two rare actions, kept apart from the question controls and each behind a confirmation: correcting
 * a team's total (a confirmation step in a dialog) and ending the game early (a second press within five seconds).
 */
export default function HostTools({ teams, busy, onAdjust, onEnd }: HostToolsProps) {
  const [adjusting, setAdjusting] = useState(false);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(timer);
  }, [armed]);

  return (
    <div className="flex shrink-0 flex-col items-center gap-2 short:gap-1">
      <div className="flex max-w-full flex-wrap justify-center gap-2 short:w-full short:flex-nowrap short:gap-1.5">
        {onAdjust && <Button variant="dark" size="sm" disabled={busy} onClick={() => setAdjusting(true)} className="border-cream short:h-12 short:min-w-0 short:px-2 short:text-xs short:whitespace-normal">
          <PencilLine aria-hidden className="size-4" />
          صحّح النتيجة
        </Button>}
        <Button
          variant={armed ? "default" : "dark"}
          size="sm"
          disabled={busy}
          className={cn("short:h-12 short:min-w-0 short:px-2 short:text-xs short:whitespace-normal", !armed && "border-cream")}
          onClick={() => {
            if (!armed) return setArmed(true);
            setArmed(false);
            onEnd();
          }}
        >
          <Flag aria-hidden className="size-4" />
          {armed ? "متأكد؟ أنهي اللعبة" : "أنهي اللعبة"}
        </Button>
      </div>
      {armed && (
        <p role="status" className="max-w-64 rounded-panel border-[3px] border-navy bg-white px-3 py-1 text-center text-sm leading-snug font-extrabold text-navy shadow-chip short:w-full short:max-w-none short:px-1.5 short:leading-tight short:text-xs">
          اللعبة هتخلص والنقط هتتثبت. اضغط تاني للتأكيد.
        </p>
      )}
      {onAdjust && <AdjustDialog open={adjusting} teams={teams} onAdjust={onAdjust} onClose={() => setAdjusting(false)} />}
    </div>
  );
}

type AdjustScore = NonNullable<HostToolsProps["onAdjust"]>;

function AdjustDialog({ open, teams, onAdjust, onClose }: { open: boolean; teams: Team[]; onAdjust: AdjustScore; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="adjust-title"
      className="m-auto w-[min(92vw,32rem)] max-h-[calc(100dvh-1rem)] overflow-auto rounded-card border-[5px] border-navy bg-white p-0 text-navy shadow-card backdrop:bg-navy/70"
    >
      {open && <AdjustForm teams={teams} onAdjust={onAdjust} onClose={onClose} />}
    </dialog>
  );
}

function AdjustForm({ teams, onAdjust, onClose }: { teams: Team[]; onAdjust: AdjustScore; onClose: () => void }) {
  const [team, setTeam] = useState<TeamNumber>(1);
  const [text, setText] = useState("");
  const [step, setStep] = useState<"edit" | "confirm">("edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (next: TeamNumber) => {
    setTeam(next);
    setText("");
  };
  const radio = useRadioGroup<TeamNumber>(
    teams.map((t) => t.number as TeamNumber),
    team,
    pick,
  );

  const current = teams.find((t) => t.number === team);
  const latin = toLatinDigits(text.trim());
  const target = /^\d{1,7}$/.test(latin) && Number(latin) <= MAX_TOTAL ? Number(latin) : null;
  const before = Number(current?.score ?? 0);
  const delta = target === null ? 0 : target - before;

  async function confirm() {
    if (target === null) return;
    setBusy(true);
    setError(null);
    const failure = await onAdjust(team, String(target));
    setBusy(false);
    if (failure) setError(failure);
    else onClose();
  }

  return (
    <div className="p-6 sm:p-8 short:p-3">
      <h2 id="adjust-title" className="mb-4 font-heading text-4xl leading-tight">
        صحّح النتيجة
      </h2>
      {step === "edit" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (target !== null) setStep("confirm");
          }}
        >
          <div role="radiogroup" aria-label="الفريق" className="grid grid-cols-2 gap-3">
            {teams.map((t) => (
              <button
                key={t.number}
                type="button"
                {...radio(t.number as TeamNumber)}
                onClick={() => pick(t.number as TeamNumber)}
                className={cn(
                  "min-h-16 cursor-pointer rounded-2xl border-4 border-navy px-3 py-1 font-heading text-2xl leading-tight",
                  teamTone(t.number).fill,
                  team === t.number ? "ring-4 ring-navy ring-offset-2 ring-offset-cream" : "opacity-60",
                )}
              >
                <span className="line-clamp-2 break-words">{t.name}</span>
              </button>
            ))}
          </div>
          <label className="block">
            <span className="mb-1 block text-base font-bold">النتيجة الجديدة (دلوقتي {formatNumber(before)})</span>
            <Input
              inputMode="numeric"
              autoComplete="off"
              dir="ltr"
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-invalid={text !== "" && target === null}
              aria-describedby="adjust-hint"
              placeholder={formatNumber(before)}
              className="text-center font-heading text-3xl"
            />
          </label>
          <p id="adjust-hint" className={cn("text-sm font-semibold", text !== "" && target === null && "text-destructive")}>
            اكتب رقم من ٠ لـ {formatNumber(MAX_TOTAL)}. إجابات الأسئلة نفسها مش هتتغير.
          </p>
          <div className="flex gap-3">
            <Button type="submit" disabled={target === null} className="flex-1">
              راجع
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              إلغاء
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <p className="text-lg font-semibold">
            «{current?.name}» هتتغير نتيجته من <b className="tabular">{formatNumber(before)}</b> إلى <b className="tabular">{formatNumber(target ?? 0)}</b>
            {delta !== 0 && (
              <span className="tabular">
                {" "}
                ({delta > 0 ? "زيادة" : "نقص"} {formatNumber(Math.abs(delta))})
              </span>
            )}
            .
          </p>
          {error && <ErrorBanner>{error}</ErrorBanner>}
          <div className="flex gap-3">
            <Button type="button" disabled={busy} onClick={confirm} className="flex-1">
              {busy ? "ثانية…" : "أكّد التغيير"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setStep("edit")}>
              رجوع
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
