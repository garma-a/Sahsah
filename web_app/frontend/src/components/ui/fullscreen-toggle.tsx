"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Maximize, Minimize } from "lucide-react";
import Button from "@/components/ui/button";
import { enterPageFullscreen, exitPageFullscreen, pageFullscreenState } from "@/lib/fullscreen";
import { cn } from "@/lib/utils";

// Keep the first-tap shortcut on phones, including in landscape.
const PHONE_QUERY = "(pointer: coarse) and (max-width: 599px), (pointer: coarse) and (max-height: 599px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  document.addEventListener("fullscreenchange", onChange);
  return () => {
    query.removeEventListener("change", onChange);
    document.removeEventListener("fullscreenchange", onChange);
  };
}

function getState() {
  return pageFullscreenState(document, window.matchMedia(PHONE_QUERY).matches);
}

export default function FullscreenToggle() {
  const state = useSyncExternalStore(subscribe, getState, () => "unavailable");
  if (state === "unavailable") return null;
  return <FullscreenButton active={state === "fullscreen"} />;
}

export function SiteFullscreen({ room, preview }: { room: boolean; preview: boolean }) {
  const state = useSyncExternalStore(subscribe, getState, () => "unavailable");

  useEffect(() => {
    if (preview) return;
    const onFirstTap = (event: PointerEvent) => {
      // The control has its own activation handler, so a tap on it must only toggle once.
      if (event.target instanceof Element && event.target.closest("[data-fullscreen-toggle]")) return;
      if (getState() === "phone") void enterPageFullscreen(document);
    };
    document.addEventListener("pointerup", onFirstTap, { once: true, capture: true });
    return () => document.removeEventListener("pointerup", onFirstTap, { capture: true });
  }, [preview]);

  const active = state === "fullscreen";
  if (!active && (room || preview || state !== "phone")) return null;
  return (
    <FullscreenButton active={active} className={cn(
      "fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-[max(0.5rem,env(safe-area-inset-left))] z-[110] bg-navy/85 text-cream ring-2 ring-cyan/70 shadow-lg",
      // In a room only the portrait rotation notice covers the header control.
      room && "hidden portrait-touch:inline-flex",
    )} />
  );
}

function FullscreenButton({ active, className }: { active: boolean; className?: string }) {
  const Icon = active ? Minimize : Maximize;
  return (
    <Button
      variant="outline"
      size="icon"
      data-fullscreen-toggle
      onClick={() => void (document.fullscreenElement ? exitPageFullscreen(document) : enterPageFullscreen(document))}
      aria-label={active ? "اخرج من الشاشة الكاملة" : "شاشة كاملة"}
      className={cn("shrink-0", className)}
    >
      <Icon aria-hidden className="size-5" strokeWidth={2.5} />
    </Button>
  );
}
