import type { GuestSeat, HostRoom } from "../stores/identity-store";

/** Ownership comes from the API. A local reconnect credential only identifies a guest seat. */
export function selectRoomRole({
  roomId, accountId, ownedRoomId, hostRoom, seat,
}: {
  roomId: string;
  accountId?: string;
  ownedRoomId?: string;
  hostRoom?: HostRoom;
  seat?: GuestSeat;
}) {
  // A control proof saved by another account on this browser is not this account's.
  hostRoom = hostRoom && (!hostRoom.accountId || hostRoom.accountId === accountId) ? hostRoom : undefined;
  if (accountId && ownedRoomId === roomId) {
    return hostRoom ? { kind: "host", control: hostRoom } as const : { kind: "claim" } as const;
  }
  if (seat && (!seat.accountId || seat.accountId === accountId)) {
    return { kind: "guest", seat } as const;
  }
  // A control proof for this room that the lookup no longer confirms (closed, expired, moved): open it as host
  // and let the server answer truthfully; the view then clears the dead proof.
  if (accountId && hostRoom) return { kind: "host", control: hostRoom } as const;
  return { kind: "join" } as const;
}

/**
 * The explicit fallback when the site or ownership check fails: a saved seat that can still prove itself.
 * An anonymous seat carries its own secret; an account seat needs the signed-in account it belongs to.
 */
export function reconnectableSeat(seat: GuestSeat | undefined, accountId?: string) {
  if (!seat) return undefined;
  return seat.accountId ? (seat.accountId === accountId ? seat : undefined) : seat.secret ? seat : undefined;
}

/**
 * For a host, a revoked or missing answer means the room is gone: closed and expired rooms answer
 * MEMBERSHIP_REVOKED or NOT_FOUND before ROOM_CLOSED, and a host cannot be removed from their own room.
 */
export function hostRoomGone(status: string, code?: string) {
  return status === "revoked"
    || (status === "failed" && (code === "MEMBERSHIP_REVOKED" || code === "NOT_FOUND" || code === "ROOM_CLOSED"));
}
