import { formatDigits } from "@/lib/format";
import { cn } from "@/lib/utils";

/** A count in a framed chip, so Arabic zero reads as a number and not as a stray dot. */
export default function NumberChip({ value, className }: { value: number; className?: string }) {
  return (
    <span
      className={cn(
        "tabular inline-grid min-w-[1.9em] place-items-center rounded-pill border-[3px] border-navy bg-yellow px-1.5 font-sans text-[1.6em] leading-[1.25] font-extrabold text-navy shadow-chip",
        className,
      )}
    >
      {formatDigits(value)}
    </span>
  );
}
