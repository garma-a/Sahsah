import type { PromoPoster } from "@/lib/api/types";

/** Posters whose end time has not passed by the given clock; those without an end time never expire. */
export function stillRunning(posters: PromoPoster[], nowMs: number): PromoPoster[] {
  return posters.filter(({ endsAt }) => {
    const end = endsAt ? Date.parse(endsAt) : Number.NaN;
    return Number.isNaN(end) || end > nowMs;
  });
}
