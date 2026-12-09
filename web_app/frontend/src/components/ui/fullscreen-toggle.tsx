"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Maximize, Minimize } from "lucide-react";
import { supportsPageFullscreen } from "@/lib/fullscreen";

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
  if (!supportsPageFullscreen(document)) return "unavailable";
  const device = window.matchMedia(PHONE_QUERY).matches ? "phone" : "other";
  return document.fullscreenElement ? `${device}-fullscreen` : device;
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    // Game screens handle landscape orientation separately.
    else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // If the browser refuses the request, the page stays usable in its current state.
  }
}

export default function FullscreenToggle({ room }: { room: boolean }) {
  const state = useSyncExternalStore(subscribe, getState, () => "unavailable");

  useEffect(() => {
    const onFirstTap = (event: PointerEvent) => {
      // The control has its own activation handler, so a tap on it must only toggle once.
      if (event.target instanceof Element && event.target.closest("[data-fullscreen-toggle]")) return;
      if (getState() === "phone") void toggleFullscreen();
    };
    document.addEventListener("pointerup", onFirstTap, { once: true, capture: true });
    return () => document.removeEventListener("pointerup", onFirstTap, { capture: true });
  }, []);

  if (state === "unavailable" || (!room && state !== "phone")) return null;
  const active = state.endsWith("-fullscreen");
  const Icon = active ? Minimize : Maximize;
  return (
    <button
      type="button"
      data-fullscreen-toggle
      onClick={toggleFullscreen}
      aria-label={active ? "اخرج من الشاشة الكاملة" : "شاشة كاملة"}
      className="fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-[max(0.5rem,env(safe-area-inset-left))] z-[90] grid size-11 place-items-center rounded-full bg-navy/85 text-cream ring-2 ring-cyan/70 shadow-lg active:translate-y-px"
    >
      <Icon aria-hidden className="size-5" strokeWidth={2.5} />
    </button>
  );
}
