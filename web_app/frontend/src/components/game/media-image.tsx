"use client";

import { ImageOff, Maximize, X } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

type MediaImageProps = {
  /** Signed URL from `useMediaLinks`; undefined while the link is being issued. */
  url?: string;
  alt: string;
  /** Links could not be issued. */
  failed?: boolean;
  onRetry?: () => void;
  className?: string;
  questionFrame?: boolean;
};

/**
 * A question or answer picture in a paper frame. The link is short-lived and signed, so an image that
 * fails to load asks for a fresh link instead of showing a broken picture.
 */
export default function MediaImage({ url: latest, alt, failed, onRetry, className, questionFrame }: MediaImageProps) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [aspect, setAspect] = useState(16 / 9);
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // Keep the current link during renewals. The question screen keys this component by media reference.
  const [url, setUrl] = useState(latest);
  if (latest && latest !== url) setUrl(latest);
  const broken = failed || (url !== undefined && brokenUrl === url);
  const picture = (
    <figure
      className={cn(
        "relative rounded-panel border-[3px] border-navy shadow-chip",
        questionFrame ? "max-h-full min-w-[min(100%,8rem)] bg-navy" : "bg-white p-1.5",
        !questionFrame && className,
      )}
      // The media slot supplies the available size. The image supplies its intrinsic ratio.
      style={questionFrame ? { aspectRatio: aspect, width: `min(100%, ${aspect * 100}cqh)` } : undefined}
    >
      {broken ? (
        <div className={cn("grid w-full content-center justify-items-center gap-2 p-2 text-center", questionFrame ? "absolute inset-0 overflow-auto rounded-[inherit] bg-cream" : "aspect-[4/3] rounded-lg bg-navy/10")}>
          <ImageOff aria-hidden className="size-8 text-navy/60" />
          <p className="text-sm font-semibold">الصورة مش راضية تظهر</p>
          {onRetry && (
            <button type="button" onClick={() => {
              setBrokenUrl(null);
              setAttempt((value) => value + 1);
              onRetry();
            }} className="inline-flex min-h-11 items-center rounded-pill border-[3px] border-navy bg-cream px-4 font-extrabold shadow-chip hover:bg-yellow">
              جرّب تاني
            </button>
          )}
        </div>
      ) : url ? (
        // A short-lived signed URL of unknown size: next/image has nothing to optimise or cache here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={attempt}
          src={url}
          alt={alt}
          draggable={false}
          onLoad={questionFrame ? ({ currentTarget }) => {
            if (currentTarget.naturalHeight) setAspect(currentTarget.naturalWidth / currentTarget.naturalHeight);
          } : undefined}
          onError={() => setBrokenUrl(url)}
          className={cn("object-contain", questionFrame ? "absolute inset-0 size-full rounded-[inherit]" : "mx-auto max-h-[46vh] w-auto max-w-full rounded-lg compact:max-h-[40vh] short:max-h-[50vh]")}
        />
      ) : (
        <div role="status" aria-label="بنحمّل الصورة" className={cn("motion-safe:animate-pulse", questionFrame ? "absolute inset-0 rounded-[inherit] bg-cream/15" : "aspect-[4/3] w-[min(24rem,60vw)] max-w-full rounded-lg bg-navy/10")} />
      )}
      {questionFrame && url && !broken && (
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          className="absolute end-2 bottom-2 inline-flex min-h-10 items-center gap-1.5 rounded-pill border-2 border-cream bg-navy px-3 text-sm font-extrabold text-cream short:min-h-8 short:px-2"
          onClick={() => {
            dialog.current?.showModal();
            setExpanded(true);
          }}
        >
          <Maximize aria-hidden className="size-4" />
          كبّر الصورة
        </button>
      )}
    </figure>
  );

  if (!questionFrame) return picture;
  return (
    <div className={cn("mx-auto grid min-w-0 place-items-center [container-type:size]", className)}>
      {picture}
      <dialog
        ref={dialog}
        aria-label={alt}
        onClose={() => {
          setExpanded(false);
          trigger.current?.focus({ preventScroll: true });
        }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-navy p-3 text-cream open:flex open:flex-col open:gap-2"
      >
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 self-end rounded-pill border-2 border-cream px-4 font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow"
        >
          <X aria-hidden className="size-5" />
          اقفل الصورة
        </button>
        {expanded && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={alt} className="min-h-0 w-full flex-1 object-contain" />
        )}
      </dialog>
    </div>
  );
}
