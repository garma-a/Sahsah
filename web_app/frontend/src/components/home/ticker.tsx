"use client";

import Link from "next/link";
import type { TickerItem } from "@/lib/api/types";
import { linkKind } from "@/lib/safe-link";
import { useSiteSettingsState } from "@/lib/use-site-settings";
import { cn } from "@/lib/utils";

// The moving banner, set in Admin → Public site → Site settings. Two copies of the track scroll by half their
// width, so the loop is seamless. With reduced motion the track stops and the first copy wraps as a static line.

function Line({ item, hidden }: { item: TickerItem; hidden?: boolean }) {
  const kind = linkKind(item.link);
  const text = <bdi>{item.text}</bdi>;
  const style = "underline decoration-yellow decoration-2 underline-offset-4 hover:text-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream";
  const tabIndex = hidden ? -1 : undefined;
  if (kind === "internal") return <Link href={item.link!} tabIndex={tabIndex} className={style}>{text}</Link>;
  if (kind === "external") return <a href={item.link} target="_blank" rel="noopener noreferrer" tabIndex={tabIndex} className={style}>{text}</a>;
  return text;
}

function Track({ items, hidden }: { items: TickerItem[]; hidden?: boolean }) {
  return (
    <ul
      dir="rtl"
      aria-hidden={hidden || undefined}
      className="flex min-w-[100vw] shrink-0 items-center justify-around whitespace-nowrap motion-reduce:min-w-0 motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:whitespace-normal"
    >
      {items.map((item, index) => (
        <li key={index} className="flex items-center">
          <Line item={item} hidden={hidden} />
          <span aria-hidden className="mx-6 text-yellow sm:mx-10">
            ★
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function Ticker({ className }: { className?: string }) {
  const site = useSiteSettingsState();
  const items = site.status === "ready" ? (site.settings.ticker ?? []) : [];
  // Hidden when Admin has no lines or the settings could not load; while loading, the empty band keeps its height.
  if (site.status !== "loading" && !items.length) return null;
  return (
    <div
      role="region"
      aria-label="إعلانات صحصح"
      className={cn("relative z-20 min-h-[2.875rem] overflow-hidden border-b-4 border-cyan bg-red py-2.5 font-sans text-[0.95rem] font-extrabold text-cream", className)}
    >
      {items.length > 0 && (
        <div dir="ltr" className="flex w-max animate-ticker hover:[animation-play-state:paused] focus-within:[animation-play-state:paused] motion-reduce:w-full motion-reduce:animate-none">
          <Track items={items} />
          <span className="contents motion-reduce:hidden">
            <Track items={items} hidden />
          </span>
        </div>
      )}
    </div>
  );
}
