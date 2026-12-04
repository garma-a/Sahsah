"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getSiteSettings } from "@/lib/api/endpoints";
import type { SiteSettings } from "@/lib/api/types";

type SiteState = { status: "loading" } | { status: "ready"; settings: SiteSettings } | { status: "error" };
const initial: SiteState = { status: "loading" };
let state: SiteState = initial;
let pending: Promise<void> | undefined;
const listeners = new Set<() => void>();

function update(next: SiteState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function loadSiteSettings() {
  if (pending || state.status === "ready") return;
  update(initial);
  pending = getSiteSettings()
    .then((settings) => update({ status: "ready", settings }))
    .catch(() => update({ status: "error" }))
    .finally(() => { pending = undefined; });
}

/** One discovery request shared by the site chrome and identity entry points. */
export function useSiteSettingsState() {
  const site = useSyncExternalStore(subscribe, () => state, () => initial);
  useEffect(() => { loadSiteSettings(); }, []);
  return site;
}

export function useSiteSettings(): SiteSettings | null {
  const site = useSiteSettingsState();
  return site.status === "ready" ? site.settings : null;
}
