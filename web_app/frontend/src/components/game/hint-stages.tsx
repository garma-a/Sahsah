import { formatDigits, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The three hint stages of a blur or zoom picture, each with the points it is worth: the picture gets
 * clearer and the award smaller. The current stage is filled; stages already passed are crossed out.
 */
export default function HintStages({ stageIndex, suggestions }: { stageIndex: number; suggestions: number[] }) {
  return (
    <ol aria-label="مراحل التلميح" className="flex flex-wrap items-center justify-center gap-2 short:gap-1">
      {suggestions.map((points, index) => {
        const current = index === stageIndex;
        const passed = index < stageIndex;
        return (
          <li
            key={index}
            aria-current={current ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-pill border-[3px] border-navy px-3 py-1 text-lg leading-tight font-extrabold short:gap-1 short:px-2 short:py-0.5 short:text-sm",
              current ? "bg-cyan shadow-chip" : passed ? "border-dashed bg-transparent text-charcoal/55 line-through decoration-2" : "bg-white",
            )}
          >
            <span className="grid size-6 place-items-center rounded-full bg-navy text-sm font-extrabold text-cream short:size-5 short:text-xs">{formatDigits(index + 1)}</span>
            <span className="tabular">{formatNumber(points)}</span>
            <span className="sr-only">{current ? "المرحلة الحالية" : passed ? "عدّت" : "لسه"}</span>
          </li>
        );
      })}
    </ol>
  );
}
