"use client";

import { useId, useRef } from "react";
import { Lock } from "lucide-react";
import Cover from "@/components/brand/cover";
import Button from "@/components/ui/button";
import type { Category } from "@/lib/api/types";
import { cn } from "@/lib/utils";

type PosterProps = {
  category: Category;
  toneIndex: number;
  selected: boolean;
  full: boolean;
  eager?: boolean;
  disabled?: boolean;
  homeCaption?: boolean;
  colorFrame?: boolean;
  onToggle: (category: Category) => void;
};

export default function Poster({ category, toneIndex, selected, full, eager, disabled, homeCaption, colorFrame, onToggle }: PosterProps) {
  const unavailable = category.publishedPackCount < 1;
  const details = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const description = useId();

  return (
    <div className="relative">
      <button
        type="button"
        aria-pressed={unavailable ? undefined : selected}
        aria-disabled={unavailable || disabled || undefined}
        disabled={unavailable || disabled}
        onClick={() => onToggle(category)}
        className={cn(
          "relative block w-full text-start",
          unavailable || disabled ? "cursor-not-allowed" : "cursor-pointer motion-safe:transition-transform motion-safe:hover:-translate-y-1",
          selected && "ring-4 ring-yellow",
          (disabled || (full && !selected && !unavailable)) && "opacity-70",
        )}
      >
        {unavailable ? (
          <span className="flex aspect-[2/3] flex-col items-center justify-center gap-2 rounded-sm border-[3px] border-dashed border-red-dark bg-cream px-2 text-center">
            <Lock aria-hidden className="size-5 text-red-dark" />
            <span className="font-extrabold text-red-dark">قريباً</span>
            <span className="text-sm font-extrabold sm:text-base">{category.name}</span>
          </span>
        ) : (
          <Cover src={category.coverUrl} name={category.name} tone={toneIndex} homeCaption={homeCaption} colorFrame={colorFrame} eager={eager} className="shadow-chip" />
        )}

        {selected && (
          <span aria-hidden className="absolute -top-2 -start-2 grid min-h-11 min-w-11 -rotate-12 place-items-center rounded-full border-2 border-cream bg-red px-1 text-xs font-extrabold text-cream shadow-chip">
            اختار
          </span>
        )}
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`عن فئة ${category.name}`}
        onClick={(event) => {
          const dialog = details.current;
          if (!dialog || !heading.current) return;
          event.currentTarget.focus();
          heading.current.autofocus = true;
          dialog.showModal();
          dialog.scrollTop = 0;
        }}
        className="absolute -bottom-3 -end-3 grid size-11 cursor-pointer place-items-center rounded-full"
      >
        <span aria-hidden className="grid size-8 place-items-center rounded-full border-[3px] border-navy bg-yellow font-heading text-lg text-navy shadow-chip">
          ؟
        </span>
      </button>
      <dialog
        ref={details}
        dir="rtl"
        aria-labelledby={title}
        aria-describedby={description}
        onClose={(event) => event.stopPropagation()}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="m-auto max-h-[90dvh] w-[min(92vw,24rem)] overflow-y-auto overscroll-contain bg-transparent p-0 pb-3 text-navy backdrop:bg-navy/70"
      >
        <div className="card-sa7 space-y-3 p-4">
          <h2 ref={heading} id={title} tabIndex={-1} className="break-words font-heading text-2xl focus:outline-none">{category.name}</h2>
          <p id={description} className="whitespace-pre-line break-words">{category.description?.trim() || "لسه مفيش وصف للفئة دي."}</p>
          <Button variant="outline" size="sm" onClick={() => details.current?.close()}>اقفل</Button>
        </div>
      </dialog>
    </div>
  );
}
