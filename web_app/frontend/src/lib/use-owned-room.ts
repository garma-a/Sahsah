"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { currentOwnedRoom } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import { isIdentityRejected } from "@/lib/api/problems";
import type { CurrentRoom } from "@/lib/api/types";
import { accountAuth } from "@/lib/player-identity";
import { useIdentityApi } from "@/providers/game-store-provider";

type Lookup = { accountId: string } & (
  | { status: "ready"; room?: CurrentRoom }
  | { status: "error"; message: string; identityRejected: boolean }
);

export function useOwnedRoom(player: { accountId: string; credential?: string } | null) {
  const identity = useIdentityApi();
  const accountId = player?.accountId;
  const credential = player?.credential;
  const [result, setResult] = useState<Lookup | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    const auth = accountAuth({ accountId, credential });
    currentOwnedRoom(auth, controller.signal)
      .then(({ room }) => {
        if (!controller.signal.aborted) setResult({ accountId, status: "ready", room });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const identityRejected = error instanceof ApiError && isIdentityRejected(error.code);
        if (credential && identityRejected && identity.getState().host?.credential === credential) {
          identity.getState().setHost(null);
        }
        setResult({ accountId, status: "error", message: messageOf(error), identityRejected });
      });
    return () => controller.abort();
  }, [accountId, credential, attempt, identity]);

  function retry() {
    setResult(null);
    setAttempt((current) => current + 1);
  }

  return { lookup: accountId && result?.accountId === accountId ? result : null, retry };
}
