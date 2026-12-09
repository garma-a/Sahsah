"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Auth } from "@/lib/api/client";
import { mediaAccess } from "@/lib/api/endpoints";
import type { Id, MediaRef } from "@/lib/api/types";

export function mediaKey(ref: MediaRef): string {
  return `${ref.kind}:${ref.boardPosition}:${ref.questionPosition}:${ref.role}:${ref.variantNumber}`;
}

export type MediaLinks = {
  /** Signed URL by `mediaKey`. Never log or persist these. */
  urls: ReadonlyMap<string, string>;
  /** Links could not be issued after the bounded retries. */
  failed: boolean;
  /** Ask again, e.g. after a playback error on an expired link. */
  retry: () => void;
};

const RENEW_EARLY_MS = 60000;
const MIN_WAIT_MS = 5000;
const RETRIES = 2;
const RENEW_RETRY_MS = 10000;
const EMPTY = { urls: new Map<string, string>(), failed: false };

/** Holds one batch of short-lived signed links for the current view, with bounded retries and early renewal. */
export function useMediaLinks(auth: RefObject<Auth | null>) {
  const [result, setResult] = useState<Pick<MediaLinks, "urls" | "failed">>(EMPTY);
  const active = useRef<{ gameId: Id; refs: MediaRef[]; key: string; cancel: () => void } | null>(null);

  const load = useCallback((gameId: Id | null, refs: MediaRef[], retry = false) => {
    const wanted = new Map(refs.map((ref) => [mediaKey(ref), ref]));
    const key = [...wanted.keys()].sort().join("|");
    const previous = active.current;
    const sameBatch = previous?.gameId === gameId && previous.key === key;
    if (sameBatch && !retry) return;
    previous?.cancel();
    active.current = null;
    if (!sameBatch) setResult(EMPTY);
    if (!gameId || !wanted.size) return;

    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let validUntil = 0;
    const requested = [...wanted.values()];

    const fetchLinks = () => {
      const current = auth.current;
      if (!current) return;
      mediaAccess(gameId, current, requested, signal)
        .then(({ links, serverTime }) => {
          if (signal.aborted) return;
          failures = 0;
          setResult({ urls: new Map(links.map((link) => [mediaKey(link.ref), link.url])), failed: false });
          const soonest = Math.min(...links.map((link) => Date.parse(link.expiresAt)));
          const left = Number.isFinite(soonest) ? soonest - Date.parse(serverTime) : 2 * RENEW_EARLY_MS;
          validUntil = Date.now() + left;
          timer = setTimeout(fetchLinks, Math.max(MIN_WAIT_MS, left - RENEW_EARLY_MS));
        })
        .catch(() => {
          if (signal.aborted) return;
          failures += 1;
          if (failures <= RETRIES) {
            timer = setTimeout(fetchLinks, 1000 * failures);
          } else if (Date.now() < validUntil) {
            // A renewal failed but the links in hand still work.
            failures = 0;
            timer = setTimeout(fetchLinks, RENEW_RETRY_MS);
          } else {
            setResult((current) => ({ ...current, failed: true }));
          }
        });
    };

    active.current = { gameId, refs: requested, key, cancel: () => {
      controller.abort();
      clearTimeout(timer);
    } };
    fetchLinks();
  }, [auth]);

  useEffect(() => () => {
    active.current?.cancel();
    active.current = null;
  }, []);

  const retry = useCallback(() => {
    const batch = active.current;
    if (batch) load(batch.gameId, batch.refs, true);
  }, [load]);

  return { media: { ...result, retry }, load };
}
