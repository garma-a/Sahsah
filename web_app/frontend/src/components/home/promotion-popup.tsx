"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/brand/icon";
import Logo from "@/components/brand/logo";
import Button from "@/components/ui/button";
import { formatDigits } from "@/lib/format";
import { promotions } from "@/lib/promotions";

const SESSION_KEY = "sahsah.promotions.seen.v1";
const SLIDE_DURATION_MS = 5000;
let shownOnPageLoad = false;

export default function PromotionPopup() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const followCta = useRef(false);
  const titleId = useId();
  const [index, setIndex] = useState(0);
  const count = promotions.length;
  const slide = promotions[index];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !count || shownOnPageLoad) return;
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
    } catch {
      // The in-memory flag still covers this page load.
    }

    const active = document.activeElement;
    previousFocus.current = active instanceof HTMLElement && active !== document.body
      ? active
      : document.getElementById("hero-play");
    dialog.showModal();
    closeButton.current?.focus();
    shownOnPageLoad = true;
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Storage can be unavailable even when reading it succeeds.
    }
  }, [count]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog?.open || count < 2) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    const stop = () => window.clearTimeout(timer);
    function schedule() {
      stop();
      if (dialog?.open && !reducedMotion.matches) {
        timer = window.setTimeout(() => setIndex((current) => (current + 1) % count), SLIDE_DURATION_MS);
      }
    }
    schedule();
    reducedMotion.addEventListener("change", schedule);
    dialog.addEventListener("close", stop);
    return () => {
      stop();
      reducedMotion.removeEventListener("change", schedule);
      dialog.removeEventListener("close", stop);
    };
  }, [count, index]);

  function restoreFocus() {
    const target = followCta.current ? document.getElementById("shelves") : previousFocus.current;
    target?.focus({ preventScroll: true });
  }

  if (!slide) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={restoreFocus}
      className="m-auto max-h-dvh w-full max-w-[600px] overflow-y-auto overscroll-contain bg-transparent px-6 py-6 text-cream backdrop:bg-navy/80"
    >
      <div className="relative mx-auto w-full max-w-[420px]">
        <div aria-hidden className="pointer-events-none absolute inset-x-1 inset-y-2 -rotate-[5deg] rounded-card border-4 border-navy bg-cyan" />
        <div aria-hidden className="pointer-events-none absolute inset-x-1 inset-y-2 rotate-[4deg] rounded-card border-4 border-navy bg-yellow" />
        <div className="relative overflow-hidden rounded-card border-[5px] border-navy bg-navy shadow-card">
          <div className="relative min-h-20">
            {slide.image && (
              <div className="relative aspect-[4/5] max-h-[min(495px,57dvh)]">
                <Image
                  src={slide.image}
                  alt=""
                  fill
                  sizes="(max-width: 480px) 85vw, 410px"
                  unoptimized
                  className="object-cover object-[center_45%] [mask-image:linear-gradient(to_bottom,var(--color-navy)_70%,transparent)]"
                />
              </div>
            )}
          </div>
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 sm:p-4">
            <Logo className="w-12" title="" />
            <Button ref={closeButton} onClick={() => dialogRef.current?.close()} variant="dark" size="icon" aria-label="اقفل الإعلان" className="border-cream shadow-none">
              <span aria-hidden>×</span>
            </Button>
          </div>

          <div className={`relative px-4 pb-6 pt-3 sm:px-5 ${slide.image ? "-mt-16" : ""}`}>
            <span className="inline-block rounded-pill bg-red px-3 py-0.5 text-sm font-extrabold text-cream">{slide.tag}</span>
            <h2 id={titleId} className="mt-1 font-heading text-4xl leading-none sm:text-5xl">{slide.title}</h2>
            <p className="mb-4 mt-2 text-sm font-bold sm:text-base">{slide.body}</p>
            <Button asChild size="lg" className="w-full rounded-panel px-3 text-xl sm:text-2xl">
              <Link
                href={slide.cta.href}
                onNavigate={() => {
                  followCta.current = slide.cta.href === "/#shelves";
                  dialogRef.current?.close();
                }}
              >
                {slide.cta.label}
              </Link>
            </Button>
          </div>
        </div>

        {count > 1 && (
          <>
            <Button size="icon" variant="outline" aria-label="الإعلان السابق" onClick={() => setIndex((index + count - 1) % count)} className="absolute -end-5 top-1/2 -translate-y-1/2 bg-cream sm:-end-14">
              <Icon name="back" />
            </Button>
            <Button size="icon" variant="outline" aria-label="الإعلان التالي" onClick={() => setIndex((index + 1) % count)} className="absolute -start-5 top-1/2 -translate-y-1/2 bg-cream sm:-start-14">
              <Icon name="back" className="rotate-180" />
            </Button>
            <div className="relative mt-3 flex flex-wrap justify-center">
              {promotions.map(({ id }, position) => (
                <button key={id} type="button" onClick={() => setIndex(position)} aria-label={`إعلان ${formatDigits(position + 1)}`} aria-current={position === index ? "true" : undefined} className="grid size-11 place-items-center rounded-full">
                  <span aria-hidden className={position === index ? "size-3 rounded-full bg-yellow" : "size-3 rounded-full bg-cream"} />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
