import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export default function Input({ className, type, ...props }: ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-14 w-full rounded-panel border-[3px] border-navy bg-white px-4 font-sans text-lg font-semibold text-navy transition-colors placeholder:text-navy/60 focus-visible:ring-[6px] focus-visible:ring-yellow disabled:cursor-not-allowed disabled:opacity-55 aria-[invalid=true]:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
