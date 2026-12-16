"use client";

import { Eye, EyeOff, Lightbulb, MonitorUp, Pause, Play, RotateCcw, Undo2 } from "lucide-react";
import Button from "@/components/ui/button";
import type { CommandName } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const actions = {
  pause_timer: { label: "وقّف الوقت", icon: Pause },
  resume_timer: { label: "كمّل الوقت", icon: Play },
  reset_timer: { label: "الوقت من الأول", icon: RotateCcw },
  advance_hint: { label: "تلميح تاني", icon: Lightbulb },
  show_memory: { label: "اعرض الصورة", icon: Eye },
  hide_memory: { label: "اخفي الصورة", icon: EyeOff },
  reveal_answer: { label: "اكشف الإجابة", icon: MonitorUp },
  return_to_board: { label: "ارجع للوحة", icon: Undo2 },
};

/** Commands that act on the open question and need nothing but its position. */
export type QuestionAction = keyof typeof actions;

const placements = {
  timer: ["pause_timer", "resume_timer", "reset_timer"],
  progress: ["advance_hint"],
  memory: ["show_memory", "hide_memory"],
  reveal: ["reveal_answer"],
  return: ["return_to_board"],
} satisfies Record<string, QuestionAction[]>;

type HostBarProps = {
  placement: keyof typeof placements;
  controls: CommandName[];
  pending: string | null;
  /** The host's main next step: full width and red. */
  primary?: boolean;
  onAct: (name: QuestionAction) => void;
};

/** Only the commands listed by the current projection are available. */
export default function HostBar({ placement, controls, pending, primary = false, onAct }: HostBarProps) {
  const available = placements[placement].filter((name) => controls.includes(name));
  if (!available.length) return null;
  const iconOnly = placement === "timer";

  return (
    <div
      role={iconOnly ? "group" : undefined}
      aria-label={iconOnly ? "تحكم في الوقت" : undefined}
      className={cn("flex flex-wrap gap-2", iconOnly && "flex-col short:gap-1")}
    >
      {available.map((name) => {
        const { label, icon: Icon } = actions[name];
        return (
          <Button
            key={name}
            size={iconOnly ? "icon" : "sm"}
            variant={primary ? "default" : placement === "return" ? "yellow" : "outline"}
            aria-label={iconOnly ? label : undefined}
            title={iconOnly ? label : undefined}
            disabled={pending !== null}
            aria-busy={pending === name || undefined}
            onClick={() => onAct(name)}
            className={cn(
              "shrink-0 motion-reduce:transition-none motion-reduce:active:translate-y-0",
              iconOnly ? "shadow-none short:size-9" : "h-auto min-h-11 whitespace-normal px-4 py-1.5 leading-tight short:min-h-9 short:px-2.5 short:text-sm",
              primary && "w-full rounded-xl text-lg short:text-base",
              placement === "return" && "rounded-xl text-lg short:text-sm",
            )}
          >
            <Icon aria-hidden className="size-4 shrink-0" strokeWidth={2.5} />
            {!iconOnly && (pending === name ? (name === "reveal_answer" ? "بنكشف…" : "ثانية…") : label)}
          </Button>
        );
      })}
    </div>
  );
}
