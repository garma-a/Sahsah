"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { ApiError, type Auth } from "@/lib/api/client";
import { getInvitation } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import type { Invitation } from "@/lib/api/types";

export function useRoomInvitation(roomId: string, auth: Auth | null, roomVersion: string | undefined, clockOffsetMs: number) {
  const credential = auth && "credential" in auth ? auth.credential : undefined;
  const getToken = auth && "getToken" in auth ? auth.getToken : undefined;
  const generation = auth?.kind === "host" ? auth.generation : undefined;
  const controlSecret = auth?.kind === "host" ? auth.controlSecret : undefined;
  // Rotation advances the room revision. Discard any earlier code immediately, even while the new read is pending.
  const request = useMemo(() => {
    if (!roomVersion || !generation || !controlSecret) return null;
    const proof = getToken ? { getToken } : credential ? { credential } : null;
    return proof && { roomId, roomVersion, auth: { ...proof, kind: "host" as const, controlSecret, generation } };
  }, [roomId, roomVersion, credential, getToken, controlSecret, generation]);
  const [result, setResult] = useState<{
    request: NonNullable<typeof request>;
    invitation: Invitation | null;
    error: string | null;
    renewable: boolean;
  } | null>(null);
  const serverNow = useEffectEvent(() => Date.now() + clockOffsetMs);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: Invitation | undefined;
    const expire = () => {
      if (!current) return;
      clearTimeout(timer);
      const remaining = Date.parse(current.expiresAt) - serverNow();
      if (remaining > 0) {
        timer = setTimeout(expire, remaining);
      } else {
        current = undefined;
        setResult({ request, invitation: null, error: "كود الغرفة انتهت صلاحيته.", renewable: true });
      }
    };
    document.addEventListener("visibilitychange", expire);
    getInvitation(request.roomId, request.auth, controller.signal)
      .then((invitation) => {
        if (controller.signal.aborted) return;
        current = invitation;
        setResult({ request, invitation, error: null, renewable: false });
        expire();
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        const code = cause instanceof ApiError ? cause.code : undefined;
        const error = code === "INVITATION_EXPIRED"
          ? "كود الغرفة انتهت صلاحيته."
          : code === "INVITATION_UNAVAILABLE"
            ? "كود الغرفة مش متاح دلوقتي."
            : messageOf(cause, "مقدرناش نحمّل الكود.");
        // An expired or cleared code is replaced by issuing a new one (the host's «كود جديد»).
        setResult({ request, invitation: null, error, renewable: code === "INVITATION_EXPIRED" || code === "INVITATION_UNAVAILABLE" });
      });
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [request]);

  return result && result.request === request ? result : { invitation: null, error: null, renewable: false };
}
