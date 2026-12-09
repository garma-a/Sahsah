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
  if (accountId && ownedRoomId === roomId) {
    return hostRoom ? { kind: "host", control: hostRoom } as const : { kind: "claim" } as const;
  }
  if (seat && (!seat.accountId || seat.accountId === accountId)) {
    return { kind: "guest", seat } as const;
  }
  return { kind: "join" } as const;
}
