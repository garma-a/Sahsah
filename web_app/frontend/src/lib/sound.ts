"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type SoundName = "tick" | "time_up" | "correct" | "nobody" | "win";
type Settings = { enabled: boolean; volume: number };
type SoundSettings = Settings & {
  toggle: () => void;
  setVolume: (volume: number) => void;
};

const defaults = { enabled: false, volume: 80 };
const settings = create<SoundSettings>()(
  persist(
    (set) => ({
      ...defaults,
      toggle: () => set((state) => ({ enabled: !state.enabled })),
      setVolume: (volume) => set({ volume }),
    }),
    {
      name: "sahsah.sound.v1",
      skipHydration: true,
      storage: createJSONStorage(() => ({
        getItem: (key) => {
          try { return window.localStorage.getItem(key); } catch { return null; }
        },
        setItem: (key, value) => {
          try { window.localStorage.setItem(key, value); } catch { /* Keep the change in memory. */ }
        },
        removeItem: (key) => {
          try { window.localStorage.removeItem(key); } catch { /* Storage is unavailable. */ }
        },
      })),
      partialize: ({ enabled, volume }) => ({ enabled, volume }),
      merge: (persisted, state) => {
        const saved = persisted as Partial<Settings> | undefined;
        const volume = saved?.volume;
        return {
          ...state,
          enabled: typeof saved?.enabled === "boolean" ? saved.enabled : state.enabled,
          volume: typeof volume === "number" && Number.isInteger(volume) && volume >= 0 && volume <= 100 ? volume : state.volume,
        };
      },
    },
  ),
);

function hydrateSettings() {
  if (!settings.persist.hasHydrated()) void settings.persist.rehydrate();
}

export function useSoundSettings() {
  useEffect(hydrateSettings, []);
  return settings();
}

const effects: Partial<Record<SoundName, HTMLAudioElement>> = {};

export function playSound(name: SoundName) {
  if (typeof window === "undefined") return;
  hydrateSettings();
  const { enabled, volume } = settings.getState();
  if (!enabled || volume === 0) return;

  try {
    let audio = effects[name];
    if (!audio) {
      audio = new Audio();
      audio.preload = "auto";
      audio.src = `/sfx/${name}.wav`;
      effects[name] = audio;
    }
    audio.volume = volume / 100;
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  } catch {
    // Audio is optional even on devices that cannot load or play it.
  }
}

// Session storage also covers reloads. Keep a bounded fallback for browsers that block storage.
const played = new Set<string>();
const MAX_REMEMBERED_EVENTS = 4096;

export function playGameSound(name: SoundName, eventKey: string) {
  if (typeof window === "undefined" || played.has(eventKey)) return;
  played.add(eventKey);
  if (played.size > MAX_REMEMBERED_EVENTS) played.delete(played.values().next().value!);

  try {
    const key = `sahsah.sfx.${eventKey}`;
    if (window.sessionStorage.getItem(key) !== null) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // The in-memory key still covers re-renders and remounts.
  }

  // Consume the event even when muted or when the browser rejects playback.
  playSound(name);
}
