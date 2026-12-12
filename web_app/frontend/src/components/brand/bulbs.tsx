import { cn } from "@/lib/utils";

export default function Bulbs({ className, orientation = "horizontal" }: { className?: string; orientation?: "horizontal" | "vertical" }) {
  return (
    <div
      aria-hidden
      className={cn("bulbs pointer-events-none", orientation === "horizontal" ? "h-[30px] w-full" : "h-full w-[30px]", className)}
    />
  );
}

/** The four corners are fixed lamps. Each straight run spaces its remaining lamps evenly. */
export function BulbFrame() {
  return (
    <div aria-hidden className="marquee-bulbs">
      <span className="marquee-bulbs-horizontal top-0" />
      <span className="marquee-bulbs-horizontal bottom-0" />
      <span className="marquee-bulbs-vertical left-0" />
      <span className="marquee-bulbs-vertical right-0" />
    </div>
  );
}
