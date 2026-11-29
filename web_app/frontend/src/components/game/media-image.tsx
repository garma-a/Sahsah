"use client";

import { ImageOff } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

type MediaImageProps = {
  /** Signed URL from `useMediaLinks`; undefined while the link is being issued. */
  url?: string;
  alt: string;
  /** Links could not be issued. */
  failed?: boolean;
  onRetry?: () => void;
  className?: string;
};

/**
 * A question or answer picture in a paper frame. The link is short-lived and signed, so an image that
 * fails to load asks for a fresh link instead of showing a broken picture.
 */
export default function MediaImage({ url: latest, alt, failed, onRetry, className }: MediaImageProps) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  // A hint stage swaps the picture: keep showing the previous one until the next link arrives.
  const [url, setUrl] = useState(latest);
  if (latest && latest !== url) setUrl(latest);
  const broken = failed || (url !== undefined && brokenUrl === url);
  return (
    <figure className={cn("relative rounded-panel border-[3px] border-navy bg-white p-1.5 shadow-chip", className)}>
      {broken ? (
        <div className="grid aspect-[4/3] w-full place-items-center gap-2 rounded-lg bg-charcoal/10 p-4 text-center">
          <ImageOff aria-hidden className="size-10 text-charcoal/60" />
          <p className="text-base font-semibold">الصورة مش راضية تظهر</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className="inline-flex min-h-11 items-center rounded-pill border-[3px] border-navy bg-cream px-4 font-extrabold shadow-chip hover:bg-yellow">
              جرّب تاني
            </button>
          )}
        </div>
      ) : url ? (
        // A short-lived signed URL of unknown size: next/image has nothing to optimise or cache here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={alt} draggable={false} onError={() => setBrokenUrl(url)} className="mx-auto max-h-[46vh] w-auto max-w-full rounded-lg object-contain compact:max-h-[40vh] short:max-h-[50vh]" />
      ) : (
        <div role="status" aria-label="بنحمّل الصورة" className="aspect-[4/3] w-[min(24rem,60vw)] max-w-full animate-pulse rounded-lg bg-charcoal/10" />
      )}
    </figure>
  );
}
