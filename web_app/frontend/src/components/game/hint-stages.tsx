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
              "flex items-center gap-1.5 rounded-pill border-[3px] border-navy px-2.5 py-1 text-sm leading-tight font-extrabold short:gap-1 short:px-1.5 short:py-0.5",
              current ? "bg-cyan shadow-chip" : passed ? "border-dashed line-through decoration-2" : "border-dashed bg-white",
            )}
          >
            <span>تلميح {formatDigits(index + 1)}</span>
            <span className="tabular border-s border-navy/40 ps-1.5 short:sr-only">{formatNumber(points)}<span className="sr-only"> نقطة</span></span>
            <span className="sr-only">{current ? "المرحلة الحالية" : passed ? "عدّت" : "لسه"}</span>
          </li>
        );
      })}
    </ol>
  );
}
