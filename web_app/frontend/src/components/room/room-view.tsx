"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, House, Link2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Backdrop from "@/components/brand/backdrop";
import CloseRoomDialog from "@/components/room/close-room-dialog";
import GameScreen from "@/components/room/game-screen";
import HostLobby from "@/components/room/host-lobby";
import PlayerLobby from "@/components/room/player-lobby";
import RoomShell from "@/components/room/room-shell";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import StatusCard from "@/components/ui/status-card";
import { type Auth } from "@/lib/api/client";
import { closeRoom, getControlStatus, previewSession, rotateInvitation, takeControl } from "@/lib/api/endpoints";
import { isConflict, messageOf, requireField } from "@/lib/api/errors";
import type { Category, Invitation, LobbyView } from "@/lib/api/types";
import { formatDigits } from "@/lib/format";
import { exitPageFullscreen } from "@/lib/fullscreen";
import { accountAuth, refreshAccount, usePlayerIdentity } from "@/lib/player-identity";
import { loadSiteSettings, useSiteSettingsState } from "@/lib/use-site-settings";
import { newOperationId, newSecret } from "@/lib/ids";
import { saveRoster } from "@/lib/roster";
import { useRoomChannel } from "@/lib/realtime/use-room-channel";
import { hostRoomGone, reconnectableSeat, selectRoomRole } from "@/lib/room-role";
import { useCategories, type CategoriesState } from "@/lib/use-categories";
import { useIntentKeys } from "@/lib/use-intent-keys";
import { useOwnedRoom } from "@/lib/use-owned-room";
import { useRoomInvitation } from "@/lib/use-room-invitation";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import type { GuestSeat } from "@/stores/identity-store";

type CategoryIndex = ReadonlyMap<string, { category: Category; index: number }>;

export default function RoomView({ roomId }: { roomId: string }) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // React can replay the effect at mount. Exit only if the room stays unmounted.
      queueMicrotask(() => {
        if (!mounted.current) void exitPageFullscreen(document);
      });
    };
  }, []);

  const hydrated = useIdentity((s) => s.hydrated);
  const host = usePlayerIdentity();
  const site = useSiteSettingsState();
  const mode = site.status === "ready" ? site.settings.identityMode : undefined;
  const accountReady = useIdentity((s) => s.accountReady);
  const identityReady = hydrated && (mode === "preview" || (mode === "phone" && accountReady));
  const proof = useMemo(() => host && accountAuth(host), [host]);
  const hostRoom = useIdentity((s) => s.hostRooms[roomId]);
  const seat = useIdentity((s) => s.guestSeats[roomId]);
  const { lookup, retry } = useOwnedRoom(identityReady ? host : null);
  const { state: catalog, retry: retryCatalog } = useCategories();
  const [useSavedSeat, setUseSavedSeat] = useState(false);

  const categories: CategoryIndex = useMemo(
    () => new Map((catalog.status === "ready" ? catalog.categories : []).map((category, index) => [category.id, { category, index }])),
    [catalog],
  );

  const catalogProp = { status: catalog.status, retry: retryCatalog };
  // When the account checks fail, a saved seat that still holds its own proof can be reopened on request.
  const savedSeat = reconnectableSeat(seat, host?.accountId);
  const guestRoom = (guest: GuestSeat) => {
    const auth: Auth = guest.accountId && proof
      ? proof
      : { kind: "guest", membershipId: guest.membershipId, secret: requireField(guest.secret) };
    return <LiveRoom key={`${roomId}:${guest.membershipId}`} roomId={roomId} auth={auth} role="guest" membershipId={guest.membershipId} categories={categories} catalog={catalogProp} />;
  };
  const reconnect = savedSeat && (
    <Button variant="outline" onClick={() => setUseSavedSeat(true)}>كمّل بمكانك المحفوظ</Button>
  );
  if (useSavedSeat && savedSeat) return guestRoom(savedSeat);
  if (hydrated && site.status === "error") {
    return <RoomShell><StatusCard title="مقدرناش نحمّل إعدادات تسجيل الدخول">
      <Button onClick={loadSiteSettings}>جرّب تاني</Button>
      {reconnect}
    </StatusCard></RoomShell>;
  }
  if (!identityReady || (host && !lookup)) {
    return (
      <RoomShell>
        <StatusCard title="ثانية…" busy />
      </RoomShell>
    );
  }
  if (lookup?.status === "error") {
    return <RoomShell><StatusCard title="مقدرناش نفتح الغرفة" text={lookup.message}>
      <Button onClick={retry}>جرّب تاني</Button>
      {reconnect}
    </StatusCard></RoomShell>;
  }
  const role = selectRoomRole({ roomId, accountId: host?.accountId, ownedRoomId: lookup?.room?.roomId, hostRoom, seat });
  if (role.kind === "host" && host && proof) {
    const { controlSecret, generation } = role.control;
    const auth: Auth = { ...proof, kind: "host", controlSecret, generation };
    return <LiveRoom key={`${roomId}:${host.accountId}:${controlSecret}`} roomId={roomId} auth={auth} role="host" bound={role.control.accountId !== undefined} categories={categories} catalog={catalogProp} />;
  }
  if (role.kind === "guest") return guestRoom(role.seat);
  if (role.kind === "claim" && host) return <Claim key={`${roomId}:${host.accountId}`} roomId={roomId} host={host} />;
  return (
    <RoomShell>
      <StatusCard title="إنت مش في الغرفة دي" text="ادخل الغرفة بالكود اللي مع المضيف.">
        <Button asChild><Link href="/join">ادخل بكود</Link></Button>
      </StatusCard>
    </RoomShell>
  );
}

/** A signed-in host opening a room this browser holds no control proof for: take control explicitly. */
function Claim({ roomId, host }: { roomId: string; host: NonNullable<ReturnType<typeof usePlayerIdentity>> }) {
  const identity = useIdentityApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function claim() {
    setBusy(true);
    setError(null);
    try {
      const account = accountAuth(host);
      // The takeover (key, new secret and the generation it replaces) is saved before sending, so a lost
      // response is retried with the same values instead of installing a second secret.
      let pending = identity.getState().pendingTakeover;
      if (pending?.roomId !== roomId) {
        const status = await getControlStatus(roomId, account);
        pending = { roomId, operationId: newOperationId(), controlSecret: newSecret(), expectedGeneration: status.roomControllerGeneration };
        identity.getState().setPendingTakeover(pending);
      }
      try {
        const receipt = await takeControl(roomId, account, pending.operationId, {
          expectedControllerGeneration: pending.expectedGeneration,
          proposedControlSecret: pending.controlSecret,
        });
        identity.getState().setHostRoom(roomId, { controlSecret: pending.controlSecret, generation: requireField(receipt.controllerGeneration), accountId: host.accountId });
        identity.getState().setPendingTakeover(null);
      } catch (cause) {
        // A conflict means the generation moved: the saved intent is stale, so the next try reads it again.
        if (isConflict(cause)) identity.getState().setPendingTakeover(null);
        throw cause;
      }
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <RoomShell>
      <StatusCard title="الغرفة دي مفتوحة من جهاز تاني" text="كمّل غرفتك من هنا. الجهاز التاني هيفقد التحكم.">
        <Button onClick={claim} disabled={busy}>
          {busy ? "ثانية…" : "كمّل من هنا"}
        </Button>
        <Button asChild variant="outline">
          <Link href="/join">ادخل بكود</Link>
        </Button>
        {error && <ErrorBanner className="w-full">{error}</ErrorBanner>}
      </StatusCard>
    </RoomShell>
  );
}

type LiveRoomProps = {
  roomId: string;
  auth: Auth;
  role: "host" | "guest";
  membershipId?: string;
  /** Host only: the saved control proof is bound to the signed-in account (legacy proofs are not). */
  bound?: boolean;
  categories: CategoryIndex;
  catalog: { status: CategoriesState["status"]; retry: () => void };
};

function LiveRoom({ roomId, auth, role, membershipId, bound = true, categories, catalog }: LiveRoomProps) {
  const router = useRouter();
  const identity = useIdentityApi();
  const isHost = role === "host";
  const intents = useIntentKeys();

  // A host credential the API is about to retire is renewed in place, then the stream re-authenticates.
  const renew = useCallback(async () => {
    const held = identity.getState().host;
    if (!held) return null;
    const session = await previewSession({ credential: held.credential });
    identity.getState().renewHost(held, session);
    return `Bearer ${session.credential}`;
  }, [identity]);

  const channel = useRoomChannel({ roomId, auth, renew: isHost && "credential" in auth ? renew : undefined });
  const { snapshot, status, error } = channel;

  // Once the room is gone, or this browser's proof is no longer accepted, forget it. A host whose control
  // secret is out of date then falls through to the explicit takeover; a guest returns to joining.
  const fenced = status === "failed" && (error?.code === "CONTROLLER_FENCED" || error?.code === "FRESH_CONTROL_SECRET_REQUIRED");
  // A host cannot be removed from their own room: a revoked or missing answer for them means the room is closed.
  const hostRoomEnded = isHost && hostRoomGone(status, error?.code, { fromFrame: channel.fromFrame, bound });
  // A legacy proof (no account) answered NOT_FOUND may belong to another account: say so, keep the proof.
  const notYourRoom = isHost && !bound && status === "failed" && error?.code === "NOT_FOUND";
  const [closedHere, setClosedHere] = useState(false);
  const gone = closedHere || status === "closed" || (status === "revoked" && !isHost) || hostRoomEnded || (status === "failed" && !isHost && [401, 403, 404, 410].includes(error?.status ?? 0));
  useEffect(() => {
    if (fenced) identity.getState().forgetRoom(roomId); // the view falls through to the takeover at once
  }, [fenced, roomId, identity]);
  useEffect(() => {
    // The "room closed" message stays on screen; its proofs are dropped when the player leaves the page.
    if (!gone) return;
    return () => identity.getState().forgetRoom(roomId);
  }, [gone, roomId, identity]);

  // Keep the lobby roster: the fallback for team players when an older API sends none in game views.
  const lobby = snapshot?.view.phase === "lobby" ? snapshot.view : null;
  useEffect(() => {
    if (lobby) saveRoster(roomId, lobby.members);
  }, [lobby, roomId]);

  const showingRoom = !gone && !!snapshot && (status === "live" || status === "reconnecting" || status === "connecting");
  const controlsRoom = showingRoom && isHost && snapshot.view.audience === "host";
  const { invitation, error: invitationError, renewable } = useRoomInvitation(
    roomId,
    controlsRoom && status !== "reconnecting" ? auth : null,
    snapshot?.source.roomVersion,
    channel.clockOffsetMs,
  );

  // An expired room code is replaced on request; the room revision moves on and the new code is read again.
  const [renewing, setRenewing] = useState(false);
  const [renewError, setRenewError] = useState<string | null>(null);
  async function renewInvitation() {
    if (!controlsRoom || renewing) return;
    const version = snapshot.source.roomVersion;
    const signature = `rotate:${version}`;
    setRenewing(true);
    setRenewError(null);
    try {
      await rotateInvitation(roomId, auth, intents.key(signature), version);
      intents.done(signature);
      channel.refresh();
    } catch (cause) {
      setRenewError(messageOf(cause, "مقدرناش نطلع كود جديد. جرّب تاني."));
      if (isConflict(cause)) channel.refresh();
    } finally {
      setRenewing(false);
    }
  }
  const renewal = controlsRoom && renewable && status !== "reconnecting"
    ? { onRenew: renewInvitation, busy: renewing, error: renewError }
    : null;

  async function closeThisRoom() {
    if (!controlsRoom) return;
    const signature = `close:${snapshot.source.roomVersion}`;
    try {
      await closeRoom(roomId, auth, intents.key(signature), snapshot.source.roomVersion);
      intents.done(signature);
      setClosedHere(true); // the proofs are dropped when this view unmounts, so no takeover card flashes
      void refreshAccount(identity);
      router.replace("/");
    } catch (cause) {
      if (isConflict(cause)) channel.refresh();
      throw cause;
    }
  }

  const shell = (children: React.ReactNode, stage?: boolean, heading?: string) => (
    <div className="relative isolate bg-navy">
      {stage && <Backdrop page={snapshot?.view.phase === "board" ? "board" : snapshot?.view.phase === "result" ? "winners" : "question"} />}
      <RoomShell status={status} stage={stage} isHost={controlsRoom} showHelp={showingRoom} heading={heading} actions={controlsRoom && (
        <>
          {stage && invitation && <GameInvitation key={invitation.joinUrl} invitation={invitation} />}
          {stage && !invitation && renewal && <RenewInvitation {...renewal} />}
          <Button asChild variant="outline" size="sm" className="px-2 max-sm:size-11 sm:px-3 short:size-11 short:px-0">
            <Link href="/">
              <House aria-hidden className="size-5 sm:hidden short:block" />
              <span className="max-sm:sr-only short:sr-only">الرئيسية</span>
            </Link>
          </Button>
          <CloseRoomDialog onConfirm={closeThisRoom} compact={stage} />
        </>
      )}>
        {children}
      </RoomShell>
    </div>
  );

  if (status === "replaced")
    return shell(
      <StatusCard title="الغرفة اتفتحت على جهاز تاني" text="بنوقف العرض هنا عشان مكانك مفتوح في مكان تاني.">
        <Button onClick={() => window.location.reload()}>افتحها هنا تاني</Button>
      </StatusCard>,
    );
  if (status === "control-lost")
    return shell(
      <StatusCard title="جهاز تاني خد التحكم" text="الغرفة بتتدار من جهاز تاني دلوقتي.">
        <Button onClick={() => identity.getState().forgetRoom(roomId)}>خد التحكم تاني</Button>
      </StatusCard>,
    );
  if (closedHere || status === "closed" || hostRoomEnded)
    return shell(
      <StatusCard title="الغرفة اتقفلت" text="الغرفة دي مبقتش شغالة.">
        <Button asChild>
          <Link href="/">الرئيسية</Link>
        </Button>
      </StatusCard>,
    );
  if (notYourRoom)
    return shell(
      <StatusCard title="إنت مش في الغرفة دي" text="ادخل الغرفة بالكود اللي مع المضيف.">
        <Button asChild><Link href="/join">ادخل بكود</Link></Button>
      </StatusCard>,
    );
  // Only a pushed revocation proves the host removed this player: a seat refused on (re)connect may mean the room closed.
  if (status === "revoked" && !isHost)
    return shell(
      <StatusCard
        title={channel.fromFrame ? "المضيف شالك من الغرفة" : "مبقتش في الغرفة دي"}
        text={channel.fromFrame ? "تقدر تدخل بكود جديد لو عايز." : "المضيف قفلها أو شالك منها. تقدر تدخل بكود جديد."}
      >
        <Button asChild>
          <Link href="/join">ادخل بكود</Link>
        </Button>
      </StatusCard>,
    );
  // A pushed revocation for a host (an expired credential, say) is not a removal: offer a reload, keep the proof.
  if (status === "failed" || (status === "revoked" && isHost))
    return shell(
      <StatusCard title="مش قادرين نفتح الغرفة" text={error?.message ?? messageOf(null)}>
        <Button onClick={() => window.location.reload()}>جرّب تاني</Button>
        <Button asChild variant="outline">
          <Link href="/">الرئيسية</Link>
        </Button>
      </StatusCard>,
    );
  if (!snapshot) return shell(<StatusCard title="بنفتح الغرفة…" busy />);

  const { view, source } = snapshot;
  if (view.phase === "lobby") {
    return shell(
      isHost ? (
        <HostLobby roomId={roomId} view={view as LobbyView} roomVersion={source.roomVersion} auth={auth} categories={categories} catalog={catalog}
          invitation={invitation} invitationError={status === "reconnecting" ? "بنعيد الاتصال…" : invitationError} renewal={renewal}
          connected={channel.connected} onRefresh={channel.refresh} />
      ) : membershipId ? (
        <PlayerLobby roomId={roomId} view={view as LobbyView} auth={auth} membershipId={membershipId} connected={channel.connected} onRefresh={channel.refresh} />
      ) : null,
      false,
      isHost ? "غرفة اللعب" : undefined,
    );
  }
  return shell(<GameScreen channel={channel} roomId={roomId} auth={auth} isHost={isHost} categories={categories} />, true, view.phase === "board" ? "لوحة اللعبة" : undefined);
}



/** Mid-game, a host whose room code ran out issues a new one so late players can still join. */
function RenewInvitation({ onRenew, busy, error }: { onRenew: () => void; busy: boolean; error: string | null }) {
  return (
    <Button variant="outline" size="sm" onClick={onRenew} disabled={busy} aria-label="كود غرفة جديد"
      title={error ?? "كود الغرفة انتهى. اطلع كود جديد عشان حد يدخل."}
      className="gap-1 whitespace-nowrap bg-yellow px-2 text-[.8125rem] text-navy">
      {error ? <CircleAlert aria-hidden className="size-4" /> : <RefreshCw aria-hidden className={busy ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"} />}
      <span className="max-sm:sr-only">{busy ? "ثانية…" : "كود جديد"}</span>
      <span role="status" className="sr-only">{error ?? ""}</span>
    </Button>
  );
}

function GameInvitation({ invitation }: { invitation: Invitation }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const Icon = copyState === "copied" ? Check : copyState === "failed" ? CircleAlert : Link2;
  const message = copyState === "copied"
    ? "اتنسخ رابط الانضمام"
    : copyState === "failed" ? "مقدرناش ننسخ الرابط" : "";
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(invitation.joinUrl);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={copyLink} aria-label="انسخ رابط الانضمام"
      className="gap-1 whitespace-nowrap bg-yellow px-2 text-[.8125rem] text-navy">
      <Icon aria-hidden className="size-4" />
      <span className="max-[666px]:sr-only">كود الغرفة</span>
      <bdi dir="ltr" className="tabular text-base">{formatDigits(invitation.code)}</bdi>
      <span role="status" className="sr-only">{message}</span>
    </Button>
  );
}
