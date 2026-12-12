"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";

const fallbackTones = ["bg-red", "bg-cyan", "bg-yellow", "bg-green", "bg-cream", "bg-navy"];
const frameTones = ["border-red", "border-cyan", "border-green", "border-yellow"];

type CoverProps = {
  src?: string;
  name: string;
  /** Category tone index for the fallback artwork. */
  tone?: number;
  /** Optional billing line. */
  credit?: string;
  homeCaption?: boolean;
  colorFrame?: boolean;
  className?: string;
  sizes?: string;
  eager?: boolean;
};

export default function Cover({ src, name, tone = 4, credit, homeCaption, colorFrame, className, sizes, eager }: CoverProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const fallbackTone = fallbackTones[((tone % fallbackTones.length) + fallbackTones.length) % fallbackTones.length];
  const frameTone = colorFrame ? frameTones[((tone % frameTones.length) + frameTones.length) % frameTones.length] : "border-navy";

  return (
    <div className={cn("@container flex aspect-[2/3] w-full flex-col overflow-hidden border-[3px] bg-cream", frameTone, className)}>
      <div className={cn("relative min-h-0 flex-1", fallbackTone)}>
        {src && src !== failedSrc && (
          <Image
            src={src}
            alt=""
            fill
            sizes={sizes}
            unoptimized
            draggable={false}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "high" : undefined}
            onError={() => setFailedSrc(src)}
            className="object-cover"
          />
        )}
      </div>
      <div className={cn(
        "border-t-[3px] px-[4%] py-[3%] text-center text-navy",
        frameTone,
        !homeCaption && "@max-[160px]:order-first @max-[160px]:border-t-0 @max-[160px]:border-b-[3px]",
      )}>
        {credit && <p aria-hidden className="text-xs font-semibold @max-[160px]:hidden">{credit}</p>}
        <p className={cn(
          "text-balance",
          homeCaption
            ? "font-sans text-[clamp(0.875rem,10cqw,1.375rem)] leading-snug font-extrabold"
            : "font-poster text-[clamp(0.8125rem,12cqw,1.75rem)] leading-tight",
        )}>{name}</p>
      </div>
    </div>
  );
}
