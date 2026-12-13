"use client";

import { Bell } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/brand/icon";
import Button from "@/components/ui/button";
import { listPromoPosters } from "@/lib/api/endpoints";
import type { PromoPoster } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { stillRunning } from "@/lib/promo-posters";
import { linkKind } from "@/lib/safe-link";
import styles from "./promo-poster-popup.module.css";

const SESSION_KEY = "sahsah.promo-posters.seen.v1";
const SLIDE_DURATION_MS = 5000;
// A slide whose artwork has neither loaded nor failed still moves on eventually.
const IMAGE_WAIT_MS = 15000;
let shownOnPageLoad = false;

export default function PromoPosterPopup() {
  const [posters, setPosters] = useState<PromoPoster[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    listPromoPosters(controller.signal)
      .then(({ items }) => { if (!controller.signal.aborted) setPosters(items); })
      .catch(() => { /* The Home slideshow is optional. */ });
    return () => controller.abort();
  }, []);

  return posters.length > 0 ? <Slideshow posters={posters} onPosters={setPosters} /> : null;
}

function Slideshow({ posters, onPosters }: { posters: PromoPoster[]; onPosters: (posters: PromoPoster[]) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const focusShelves = useRef(false);
  const dialogId = useId();
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(new Set());
  const count = posters.length;
  const slide = posters[index] ?? posters[0]!;
  const slideLoaded = loaded.has(slide.id);
  const cta = linkKind(slide.linkUrl);
  const offset = (step: number) => setIndex((current) => (current + step + count) % count);
  // The bar fills while the slide is really counting down: loaded, and not paused by hover or focus.
  const running = open && count > 1 && slideLoaded && !hovered && !focused;
  const markLoaded = (id: string) => setLoaded((current) => (current.has(id) ? current : new Set(current).add(id)));

  function show() {
    const element = dialog.current;
    if (!element || element.open) return;
    setIndex(0);
    setLoaded(new Set());
    setOpen(true);
    element.showModal();
    element.focus({ preventScroll: true });
    setHovered(window.matchMedia("(hover: hover)").matches && !!panel.current?.matches(":hover"));
  }

  // The header button asks the API again, so a poster that ended while Home stayed open is not shown.
  async function showCurrent() {
    if (busy) return;
    setBusy(true);
    let current: PromoPoster[];
    try {
      current = (await listPromoPosters()).items;
    } catch {
      // Offline or slow: use the list loaded with the page, minus anything that has ended since.
      current = stillRunning(posters, Date.now());
    } finally {
      setBusy(false);
    }
    setIndex(0);
    onPosters(current);
    if (current.length > 0) show();
  }

  useEffect(() => {
    if (shownOnPageLoad) return;
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
    } catch {
      // The page-load flag also works when session storage is blocked.
    }
    // Wait until the dialog has mounted and let a manual open take priority.
    const frame = requestAnimationFrame(() => {
      if (shownOnPageLoad) return;
      // Another dialog (such as the preview passcode) already has the player's attention.
      if (document.querySelector("dialog[open]")) return;
      shownOnPageLoad = true;
      show();
      try { sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* Storage is optional. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Fetch the next slide's artwork while this one is showing.
  const nextImage = count > 1 ? posters[(index + 1) % count]?.imageUrl : undefined;
  useEffect(() => {
    if (open && nextImage) new window.Image().src = nextImage;
  }, [nextImage, open]);

  useEffect(() => {
    if (!open || count < 2 || hovered || focused) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    function schedule() {
      window.clearTimeout(timer);
      if (!motion.matches) {
        // The viewing time starts once the artwork has loaded or failed to.
        timer = window.setTimeout(() => {
          if (dialog.current?.open) setIndex((current) => (current + 1) % count);
        }, slideLoaded ? SLIDE_DURATION_MS : IMAGE_WAIT_MS);
      }
    }
    schedule();
    motion.addEventListener("change", schedule);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener("change", schedule);
    };
  }, [count, focused, hovered, index, open, slideLoaded]);

  return (
    <>
      <Button ref={trigger} variant="outline" size="icon" aria-label="العروض" title="العروض" aria-haspopup="dialog" aria-controls={dialogId} disabled={busy} aria-busy={busy} className="border-cream motion-reduce:transition-none" onClick={() => void showCurrent()}>
        <Bell aria-hidden className="size-5" strokeWidth={2.5} />
      </Button>
      <dialog
        ref={dialog}
        id={dialogId}
        tabIndex={-1}
        aria-label="عروض صحصح"
        className={styles.popup}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        onClose={() => {
          setOpen(false);
          setFocused(false);
          setHovered(false);
          const target = focusShelves.current ? document.getElementById("shelves") : trigger.current;
          focusShelves.current = false;
          target?.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          if (count < 2 || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
          event.preventDefault();
          offset(event.key === "ArrowLeft" ? 1 : -1);
        }}
      >
        <div
          ref={panel}
          className={styles.panel}
          onClick={(event) => {
            // The gutters around the card read as backdrop, so a tap there closes like the backdrop does.
            if (event.target === event.currentTarget || (event.target as HTMLElement).dataset.layer !== undefined) dialog.current?.close();
          }}
          onMouseEnter={() => setHovered(window.matchMedia("(hover: hover)").matches)}
          onMouseLeave={() => setHovered(false)}
          onFocusCapture={() => setFocused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
          }}
        >
          <span aria-hidden data-layer className={`${styles.layer} bg-cyan -rotate-6`} />
          <span aria-hidden data-layer className={`${styles.layer} bg-yellow rotate-5`} />
          <div className={styles.card}>
            <div className="flex items-center gap-2">
              {/* First in the tab order, shown at the row's end as in the draft. */}
              <Button onClick={() => dialog.current?.close()} variant="dark" size="icon" aria-label="اقفل العروض" className="order-last ms-auto size-9 shrink-0 border-cream text-lg shadow-none">
                <span aria-hidden>×</span>
              </Button>
              {count > 1 && (
                <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto" role="group" aria-label="اختار عرض">
                  {posters.map(({ id }, position) => (
                    <button key={id} type="button" onClick={() => setIndex(position)} aria-label={`عرض ${formatDigits(position + 1)}`} aria-current={position === index ? "true" : undefined}
                      className="flex h-6 min-w-6 flex-1 items-center rounded-sm focus-visible:outline-2 focus-visible:outline-yellow">
                      <span aria-hidden className={`block h-1.5 w-full overflow-hidden rounded-pill ${position === index ? "bg-cream/60" : "bg-cream/30"}`}>
                        {position < index && <span className="block h-full w-full bg-yellow" />}
                        {position === index && (
                          <span key={`${index}-${running}`} className={running ? `block h-full bg-yellow ${styles.progress}` : "block h-full w-0"} />
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.slide}>
              <div
                className={styles.artwork}
                onTouchStart={(event) => {
                  const start = event.touches[0];
                  touch.current = start && event.touches.length === 1 ? { x: start.clientX, y: start.clientY } : null;
                }}
                onTouchCancel={() => { touch.current = null; }}
                onTouchEnd={(event) => {
                  const start = touch.current;
                  const end = event.changedTouches[0];
                  touch.current = null;
                  if (!start || !end || count < 2 || event.touches.length > 0) return;
                  const dx = end.clientX - start.x;
                  const dy = end.clientY - start.y;
                  if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) offset(dx < 0 ? 1 : -1);
                }}
              >
                {!slideLoaded && (
                  <div role="status" className="absolute inset-0 grid place-items-center rounded-panel bg-cream/10 motion-safe:animate-pulse">
                    <span className="font-bold text-cream/80">بنحمّل العرض…</span>
                  </div>
                )}
                {open && <Image key={slide.id} src={slide.imageUrl} alt="" fill unoptimized draggable={false} className="rounded-panel object-contain" onLoad={() => markLoaded(slide.id)} onError={() => markLoaded(slide.id)} />}
              </div>
              <div className={styles.caption} aria-live={hovered || focused ? "polite" : "off"}>
                {slide.tag && <span className="inline-block rounded-pill bg-red px-3 py-0.5 text-sm font-extrabold text-cream">{slide.tag}</span>}
                <h2 className="mt-1 font-poster text-[clamp(1.75rem,5vw,2.5rem)] leading-tight">{slide.title}</h2>
                <p className="mt-1 text-sm font-bold leading-snug">{slide.body}</p>
                {cta && slide.linkUrl && slide.linkLabel && (
                  <Button asChild size="sm" className="mt-3 h-auto min-h-11 w-full whitespace-normal px-3 py-2 text-center">
                    {cta === "internal" ? (
                      <Link href={slide.linkUrl} onNavigate={() => {
                        focusShelves.current = slide.linkUrl === "/#shelves";
                        dialog.current?.close();
                      }}>{slide.linkLabel}</Link>
                    ) : (
                      <a href={slide.linkUrl} onClick={() => dialog.current?.close()}>{slide.linkLabel}</a>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {count > 1 && (
            <>
              <Button size="icon" variant="outline" aria-label="العرض اللي قبله" onClick={() => offset(-1)} className={`${styles.arrow} ${styles.previous} size-10 bg-cream`}>
                <Icon name="back" className="rotate-180" />
              </Button>
              <Button size="icon" variant="outline" aria-label="العرض اللي بعده" onClick={() => offset(1)} className={`${styles.arrow} ${styles.next} size-10 bg-cream`}>
                <Icon name="back" />
              </Button>
              <p className={styles.hint}>
                <span className="motion-reduce:hidden">بيقلب لوحده كل {formatDigits(SLIDE_DURATION_MS / 1000)} ثواني · </span>
                دوس على الأسهم أو اسحب عشان تقلب
              </p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
