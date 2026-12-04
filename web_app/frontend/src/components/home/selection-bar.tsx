"use client";

import Image from "next/image";
import Button from "@/components/ui/button";
import type { Category } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { BOARD_SIZE } from "@/stores/draft-store";

type SelectionBarProps = {
  selected: string[];
  categories: Category[];
  notice: string | null;
  onStart: () => void;
  startDisabled: boolean;
};

export default function SelectionBar({ selected, categories, notice, onStart, startDisabled }: SelectionBarProps) {
  const count = selected.length;
  const ready = count >= BOARD_SIZE;

  return (
    <div className="sticky top-0 z-20 -mx-3 bg-white px-3 pb-5 pt-[max(0.75rem,env(safe-area-inset-top))] sm:-mx-6 sm:px-6">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-panel border-4 border-cyan bg-navy px-3 py-2 text-cream shadow-[0_0_0_3px_var(--color-navy)] sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-5">
        <p className="font-heading text-xl sm:text-center">
          اختيارك{" "}
          <bdi dir="ltr" className="font-sans text-lg font-extrabold text-yellow sm:block">{formatDigits(count)}/{formatDigits(BOARD_SIZE)}</bdi>
        </p>
        <div aria-hidden className="col-span-2 row-start-2 grid w-full max-w-52 grid-cols-6 gap-1.5 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:max-w-80">
          {Array.from({ length: BOARD_SIZE }, (_, index) => {
            const category = categories.find((item) => item.id === selected[index]);
            return (
              <div key={index} className={category
                ? "relative grid aspect-[2/3] place-items-center overflow-hidden rounded-sm border-2 border-yellow bg-cream px-0.5 text-center text-xs font-extrabold text-navy"
                : "grid aspect-[2/3] place-items-center rounded-sm border-2 border-dashed border-cream/40 font-extrabold text-cream/60"}
              >
                {category?.coverUrl ? (
                  <Image src={category.coverUrl} alt="" fill sizes="64px" unoptimized className="object-cover" />
                ) : category ? (
                  <span className="line-clamp-3">{category.name}</span>
                ) : "+"}
              </div>
            );
          })}
        </div>
        <p role="status" className={notice ? "col-span-full order-last text-sm font-bold text-yellow" : "sr-only"}>
          {notice ?? (count > 0 ? `اخترت ${formatDigits(count)}/${formatDigits(BOARD_SIZE)} فئات، يلا عشان نبتدي` : null)}
        </p>
        <Button onClick={onStart} disabled={!ready || startDisabled} size="sm" aria-describedby={ready ? undefined : "bar-hint"} className="col-start-2 row-start-1 mb-1 sm:col-start-3 sm:min-w-36">
          يلا نلعب
        </Button>
        {!ready && (
          <span id="bar-hint" className="sr-only">
            لازم تختار {formatDigits(BOARD_SIZE)} فئات الأول
          </span>
        )}
      </div>
    </div>
  );
}
