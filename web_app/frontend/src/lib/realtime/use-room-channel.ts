"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, LANGUAGE, REALTIME_URL, bearer, type Auth } from "@/lib/api/client";
import { getRoom } from "@/lib/api/endpoints";
import { asApiError } from "@/lib/api/errors";
import type { AudioRef, Id, Playback, Snapshot } from "@/lib/api/types";
import { questionMedia } from "@/lib/question-media";
import { useMediaLinks, type MediaLinks } from "@/lib/use-media-links";
import { isStale } from "./ordering";

export type ChannelStatus =
  | "connecting" // first load
  | "live"
  | "reconnecting" // the socket dropped; the last state stays on screen
  | "replaced" // the same seat opened on another tab or device
  | "control-lost" // another device took over hosting
  | "revoked" // removed from the room
  | "closed" // the room was closed
  | "failed"; // the room could not be loaded at all

export type RoomChannel = {
  snapshot: Snapshot | null;
  status: ChannelStatus;
  error: ApiError | null;
  /** True when the final status came from a pushed frame rather than an HTTP answer or the handshake. */
  fromFrame: boolean;
  /** Membership ids with a live socket (presence is a separate, disposable channel). */
  connected: ReadonlySet<Id>;
  /** Server clock minus this device clock (ms), taken from the newest state: deadlines are the server's. */
  clockOffsetMs: number;
  /** The host clip's transient play state, mirrored to viewers (presence; never a game change). */
  playback: Playback | null;
  media: MediaLinks;
  /** Host only: report an actual play, pause, seek or end of the current clip. */
  sendPlayback: (input: PlaybackReport) => void;
  /** Reload the current projection over HTTP, e.g. after a command or a conflict. */
  refresh: () => void;
};

export type PlaybackReport = { gameId: Id; gameVersion: string; controllerGeneration: string; media: AudioRef; playing: boolean; positionMs: number };

type Frame = { event: string; data: Record<string, unknown> };

const FIRST_DELAY_MS = 500;
const MAX_DELAY_MS = 30000;

/**
 * What a `protocol_error` code means for the stream. The server sends it with the connection's own stream id,
 * possibly before `authenticated`, and then closes. Terminal codes stop the reconnect loop; anything else
 * (capacity, busy, timeout) is transient and reconnects as usual.
 */
function terminalStatus(code: string): { status: ChannelStatus; httpStatus: number } | null {
  switch (code) {
    case "ROOM_CLOSED":
    case "ROOM_EXPIRED":
    case "GAME_EXPIRED":
      return { status: "closed", httpStatus: 410 };
    case "MEMBERSHIP_REVOKED":
    case "PARTICIPATION_ENDED":
      return { status: "revoked", httpStatus: 403 };
    case "CONTROLLER_FENCED":
    case "FRESH_CONTROL_SECRET_REQUIRED":
      return { status: "control-lost", httpStatus: 403 };
    case "UNAUTHENTICATED":
    case "INVALID_PROOF":
    case "CREDENTIAL_EXPIRED":
      return { status: "failed", httpStatus: 401 };
    case "NOT_FOUND":
      return { status: "failed", httpStatus: 404 };
    default:
      return null;
  }
}

/**
 * The room's live view. It renders only what the server projects: an HTTP snapshot for first paint, then
 * complete states pushed over the native WebSocket. Frames from an old stream, duplicates and states older than
 * what is on screen are discarded; after a drop it reconnects with full jitter and resyncs from a fresh state.
 */
export function useRoomChannel(input: {
  roomId: Id;
  auth: Auth | null;
  /** Host only: returns a fresh bearer value when the API says the credential is about to expire. */
  renew?: () => Promise<string | null>;
}): RoomChannel {
  const { roomId, auth, renew } = input;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<ChannelStatus>("connecting");
  const [error, setError] = useState<ApiError | null>(null);
  const [fromFrame, setFromFrame] = useState(false);
  const [connected, setConnected] = useState<ReadonlySet<Id>>(new Set());
  const [reloads, setReloads] = useState(0);
  const [playback, setPlayback] = useState<Playback | null>(null);
  // Set once the socket reached a final answer (closed, revoked, replaced...): a late HTTP failure must not overwrite it.
  const stoppedRef = useRef(false);
  const sendRef = useRef<(frame: object) => void>(() => {});
  const playbackSequence = useRef(0);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const snapshotRef = useRef<Snapshot | null>(null);
  const authRef = useRef<Auth | null>(auth);
  const { media, load: loadMedia } = useMediaLinks(authRef);
  const renewRef = useRef(renew);
  useEffect(() => {
    authRef.current = auth;
    renewRef.current = renew;
  });

  const accept = useCallback((next: Snapshot) => {
    if (stoppedRef.current || isStale(snapshotRef.current, next.source)) return;
    snapshotRef.current = next;
    const view = next.view;
    // The active projection is the first place the API exposes these refs. Start signing before rendering it.
    if (view.phase === "question" || view.phase === "answer") {
      loadMedia(view.gameId, questionMedia(view, authRef.current?.kind === "host").refs);
    } else {
      loadMedia(null, []);
    }
    const serverNow = Date.parse(next.serverTime);
    if (Number.isFinite(serverNow)) setClockOffsetMs(serverNow - Date.now());
    setSnapshot(next);
  }, [loadMedia]);

  const refresh = useCallback(() => setReloads((n) => n + 1), []);

  const hasAuth = auth !== null;

  // HTTP snapshot: first paint and every explicit refresh.
  useEffect(() => {
    const current = authRef.current;
    if (!current) return;
    const controller = new AbortController();
    getRoom(roomId, current, controller.signal)
      .then((next) => {
        if (controller.signal.aborted || stoppedRef.current) return;
        accept(next);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted || stoppedRef.current) return;
        // A failed refresh keeps the last good state; only a room that never loaded is a hard failure.
        if (!snapshotRef.current && !stoppedRef.current) {
          setError(asApiError(cause));
          setStatus("failed");
        }
      });
    return () => controller.abort();
  }, [roomId, hasAuth, reloads, accept]);

  // WebSocket with reconnect.
  useEffect(() => {
    if (!hasAuth) return;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;
    let authorizing = false;
    let streamId: string | null = null;
    let lastSequence = BigInt(-1);
    let connectedBefore = false;

    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
    };

    stoppedRef.current = false;
    const stop = (next: ChannelStatus, failure?: ApiError, pushed = false) => {
      stopped = true;
      stoppedRef.current = true;
      setFromFrame(pushed);
      loadMedia(null, []);
      if (failure) setError(failure);
      clearTimer();
      setStatus(next);
      socket?.close(1000);
    };

    const scheduleReconnect = () => {
      if (stopped) return;
      setStatus((current) => (current === "connecting" && !snapshotRef.current ? current : "reconnecting"));
      const ceiling = Math.min(MAX_DELAY_MS, FIRST_DELAY_MS * 2 ** attempt);
      const delay = Math.max(FIRST_DELAY_MS, Math.random() * ceiling);
      attempt += 1;
      clearTimer();
      timer = setTimeout(connect, delay);
    };

    const authorize = async (): Promise<{ authorization: string; controllerSecret?: string } | null> => {
      const current = authRef.current;
      const authorization = current && await bearer(current);
      if (!current || !authorization) return null;
      return current.kind === "host" ? { authorization, controllerSecret: current.controlSecret } : { authorization };
    };

    function handle(frame: Frame) {
      const data = frame.data;
      if (frame.event === "protocol_error") {
        // Read before the stream filter: a rejected authentication arrives with no authenticated stream yet.
        const code = String(data.code ?? "");
        const terminal = terminalStatus(code);
        if (terminal) stop(terminal.status, terminal.status === "failed" || terminal.status === "revoked" ? new ApiError(terminal.httpStatus, code) : undefined);
        return;
      }
      if (frame.event === "authenticated") {
        streamId = String(data.streamId);
        lastSequence = BigInt(String(data.sequence));
        attempt = 0;
        setStatus("live");
        // Changes made while the socket was down are not replayed: take the current state over HTTP as well.
        if (connectedBefore) setReloads((n) => n + 1);
        connectedBefore = true;
        return;
      }
      if (String(data.streamId) !== streamId) return; // frame from a replaced stream
      const sequence = BigInt(String(data.sequence));
      if (sequence <= lastSequence) return; // duplicate or reordered
      lastSequence = sequence;

      switch (frame.event) {
        case "state":
          accept({ source: data.source, serverTime: String(data.serverTime), language: LANGUAGE, view: data.view } as Snapshot);
          break;
        case "presence":
          setConnected(new Set((data.members as { membershipId: string; connected: boolean }[]).filter((m) => m.connected).map((m) => m.membershipId)));
          setPlayback((data.playback as Playback | undefined) ?? null);
          break;
        case "resync_required":
          socket?.send(JSON.stringify({ event: "resync", data: {} }));
          setReloads((n) => n + 1);
          break;
        case "credential_expiring": {
          const current = authRef.current;
          const renewal = renewRef.current?.() ?? (current && "getToken" in current ? bearer(current, true) : Promise.resolve(null));
          renewal
            .then((authorization) => {
              if (!authorization) throw new ApiError(401, "CREDENTIAL_EXPIRED");
              const secret = authRef.current?.kind === "host" ? authRef.current.controlSecret : undefined;
              if (socket?.readyState === WebSocket.OPEN)
                socket.send(JSON.stringify({ event: "reauthenticate", data: { authorization, ...(secret ? { controllerSecret: secret } : {}) } }));
            })
            .catch((cause: unknown) => {
              stop("failed", asApiError(cause, "CREDENTIAL_EXPIRED"));
            });
          break;
        }
        case "stream_replaced":
          stop("replaced");
          break;
        case "control_revoked":
          stop("control-lost");
          break;
        case "membership_revoked":
          stop("revoked", new ApiError(403, String(data.code ?? "MEMBERSHIP_REVOKED")), true);
          break;
        case "room_closed":
          stop("closed");
          break;
      }
    }

    async function connect() {
      if (stopped || authorizing || socket) return;
      authorizing = true;
      let credentials;
      try {
        credentials = await authorize();
      } catch (cause) {
        if (stopped) return;
        if (cause instanceof ApiError && cause.status === 401) stop("failed", cause);
        else scheduleReconnect();
        return;
      } finally {
        authorizing = false;
      }
      if (stopped || !credentials) return;
      streamId = null;
      const ws = new WebSocket(REALTIME_URL);
      socket = ws;
      sendRef.current = (frame) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
      };
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            event: "authenticate",
            data: { protocolVersion: 1, roomId, language: LANGUAGE, ...credentials },
          }),
        );
      };
      ws.onmessage = (message) => {
        if (socket !== ws) return; // a replaced or closed socket no longer speaks for the room
        try {
          handle(JSON.parse(String(message.data)) as Frame);
        } catch {
          // A frame this client cannot read is dropped; the next complete state replaces it.
        }
      };
      ws.onclose = () => {
        if (socket === ws) {
          socket = null;
          setConnected(new Set());
          setPlayback(null);
          scheduleReconnect();
        }
      };
      ws.onerror = () => ws.close();
    }

    const wake = () => {
      if (stopped || socket) return;
      attempt = 0;
      clearTimer();
      connect();
    };
    const onVisible = () => document.visibilityState === "visible" && wake();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", onVisible);

    connect();
    return () => {
      stopped = true;
      clearTimer();
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", onVisible);
      if (socket) {
        const closing = socket;
        socket = null;
        closing.close(1000);
      }
    };
  }, [roomId, hasAuth, accept, loadMedia]);

  const sendPlayback = useCallback((input: PlaybackReport) => {
    playbackSequence.current += 1;
    sendRef.current({ event: "playback_status", data: { ...input, playbackSequence: String(playbackSequence.current) } });
  }, []);

  return { snapshot, status, error, fromFrame, connected, clockOffsetMs, playback, media, sendPlayback, refresh };
}
