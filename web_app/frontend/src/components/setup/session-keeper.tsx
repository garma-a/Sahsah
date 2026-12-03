"use client";

import { useEffect } from "react";
import { getMe, previewSession } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/client";
import { isIdentityRejected } from "@/lib/api/problems";
import { firebaseAccountAuth, mayHaveFirebaseSession, onFirebaseSessionAvailable, watchFirebaseSession } from "@/lib/firebase-session";
import { useSiteSettings } from "@/lib/use-site-settings";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";

const RENEW_WITHIN_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Keeps the host's 30-day preview credential fresh: sending the held credential with the display name
 * renews it (ADR 0017). A credential the API no longer accepts is dropped, so the next "العب!" asks again.
 */
export default function SessionKeeper() {
  const hydrated = useIdentity((s) => s.hydrated);
  const host = useIdentity((s) => s.host);
  const identity = useIdentityApi();
  const mode = useSiteSettings()?.identityMode;

  useEffect(() => {
    if (!hydrated || !host) return;
    if (mode === "phone") {
      identity.getState().setHost(null);
      return;
    }
    if (mode !== "preview") return;
    if (new Date(host.expiresAt).getTime() - Date.now() > RENEW_WITHIN_MS) return;
    let cancelled = false;
    previewSession({ credential: host.credential, displayName: host.displayName })
      .then((session) => {
        if (cancelled) return;
        identity.getState().setHost({
          credential: session.credential,
          expiresAt: session.expiresAt,
          accountId: session.accountId,
          displayName: session.displayName,
        });
      })
      .catch((error: unknown) => {
        if (cancelled || !(error instanceof ApiError)) return;
        if (isIdentityRejected(error.code)) identity.getState().setHost(null);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrated, host, identity, mode]);

  useEffect(() => {
    if (!hydrated || mode !== "phone") return;
    let cancelled = false;
    let watching = false;
    let unsubscribe: (() => void) | undefined;
    let request: AbortController | undefined;

    function watch() {
      if (watching) return;
      if (!mayHaveFirebaseSession()) {
        identity.setState({ accountReady: true });
        return;
      }
      watching = true;
      void watchFirebaseSession((signedIn) => {
        if (cancelled) return;
        request?.abort();
        if (!signedIn) {
          identity.setState({ account: null, accountReady: true });
          return;
        }
        const controller = new AbortController();
        request = controller;
        getMe(firebaseAccountAuth(), controller.signal)
          .then(({ accountId, displayName }) => {
            if (!controller.signal.aborted) {
              identity.setState((state) => ({
                account: state.account?.accountId === accountId && state.account.displayName === displayName
                  ? state.account
                  : { accountId, displayName },
                accountReady: true,
              }));
            }
          })
          .catch((error: unknown) => {
            if (controller.signal.aborted) return;
            const rejected = error instanceof ApiError && (isIdentityRejected(error.code) || error.code === "ACCOUNT_BANNED");
            identity.setState(rejected ? { account: null, accountReady: true } : { accountReady: true });
          });
      })
        .then((stop) => {
          if (cancelled) stop();
          else unsubscribe = stop;
        })
        .catch(() => {
          watching = false;
          if (!cancelled) identity.setState({ accountReady: true });
        });
    }

    const stopListening = onFirebaseSessionAvailable(watch);
    watch();
    return () => {
      cancelled = true;
      request?.abort();
      unsubscribe?.();
      stopListening();
    };
  }, [hydrated, identity, mode]);

  return null;
}
