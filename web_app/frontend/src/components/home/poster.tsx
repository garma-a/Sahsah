"use client";

import { Lock } from "lucide-react";
import Cover from "@/components/brand/cover";
import type { Category } from "@/lib/api/types";
import { cn } from "@/lib/utils";

type PosterProps = {
  category: Category;
  toneIndex: number;
  selected: boolean;
  full: boolean;
  eager?: boolean;
  disabled?: boolean;
  onToggle: (category: Category) => void;
};

export default function Poster({ category, toneIndex, selected, full, eager, disabled, onToggle }: PosterProps) {
  const unavailable = category.publishedPackCount < 1;

  return (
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
        <Cover src={category.coverUrl} name={category.name} tone={toneIndex} eager={eager} className="shadow-chip" />
      )}

      {selected && (
        <span aria-hidden className="absolute -top-2 -start-2 grid min-h-11 min-w-11 -rotate-12 place-items-center rounded-full border-2 border-cream bg-red px-1 text-xs font-extrabold text-cream shadow-chip">
          اختار
        </span>
      )}
      {!unavailable && (
        <span aria-hidden className="absolute -bottom-2 -end-2 grid size-8 place-items-center rounded-full border-[3px] border-navy bg-yellow font-heading text-lg text-navy shadow-chip">
          ؟
        </span>
      )}
      {category.description && <span className="sr-only">{category.description}</span>}
    </button>
  );
}
