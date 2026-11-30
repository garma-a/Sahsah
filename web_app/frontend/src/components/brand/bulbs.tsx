import { cn } from "@/lib/utils";

export default function Bulbs({ className, orientation = "horizontal" }: { className?: string; orientation?: "horizontal" | "vertical" }) {
  return (
    <div
      aria-hidden
      className={cn("bulbs pointer-events-none", orientation === "horizontal" ? "h-[30px] w-full" : "h-full w-[30px]", className)}
    />
  );
}
