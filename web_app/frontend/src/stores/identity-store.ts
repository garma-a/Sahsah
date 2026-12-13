import { createJSONStorage, persist } from "zustand/middleware";
import { createStore } from "zustand/vanilla";
import type { Id, PreviewSession, ShopCheckoutRequest, SignedInAccount, TeamNumber } from "@/lib/api/types";
import { clearRoster } from "@/lib/roster";

/** localStorage key of the persisted identity; other tabs watch it (see the provider). */
export const IDENTITY_STORAGE_KEY = "sahsah.identity.v1";

export type AccountSummary = Pick<SignedInAccount, "accountId" | "displayName" | "avatarKey" | "tokenBalance">;
export type HostIdentity = Omit<PreviewSession, "avatarKey"> & Partial<Pick<PreviewSession, "avatarKey">>;
/** What this browser needs to keep running a room it created. Entries saved before `accountId` existed lack it. */
export type HostRoom = { controlSecret: string; generation: string; accountId?: Id };
/** A takeover saved before sending: key, new secret and the generation it replaces, so a retry is identical. */
export type PendingTakeover = { roomId: Id; operationId: string; controlSecret: string; expectedGeneration: string };
/** Saved before submitting so a reload can recover the same order. One per buyer, so another account cannot overwrite it. */
export type PendingShopOrder = {
  accountId: Id; operationId: Id; quantity: number; promoCode: string; gift?: { phone: string }; replacesPendingOrderId?: Id; orderId?: Id;
  expectedQuote?: ShopCheckoutRequest["expectedQuote"];
};
/** A guest's private seat proof, with the invitation code it was joined by. It lives only in this browser. */
export type GuestSeat = { code: string; membershipId: Id; displayName: string }
  & ({ accountId?: undefined; secret: string } | { accountId: Id; secret?: undefined });
/** A join saved before sending, so a lost response retries the same seat. */
export type PendingJoin = {
  code: string;
  operationId: string;
  displayName: string;
  teamNumber: TeamNumber;
} & ({ accountId?: undefined; secret: string } | { accountId: Id; secret?: undefined });

type IdentityState = {
  hydrated: boolean;
  host: HostIdentity | null;
  account: AccountSummary | null;
  accountReady: boolean;
  hostRooms: Record<Id, HostRoom>;
  guestSeats: Record<Id, GuestSeat>;
  guestName: string;
  pendingJoin: PendingJoin | null;
  pendingTakeover: PendingTakeover | null;
  pendingShopOrders: Record<Id, PendingShopOrder>;
};
type IdentityActions = {
  setPendingTakeover: (pending: PendingTakeover | null) => void;
  setHost: (host: HostIdentity | null) => void;
  renewHost: (held: HostIdentity, session: PreviewSession) => void;
  setHostRoom: (roomId: Id, room: HostRoom) => void;
  forgetRoom: (roomId: Id) => void;
  setGuestSeat: (roomId: Id, seat: GuestSeat) => void;
  setGuestName: (name: string) => void;
  setPendingJoin: (pending: PendingJoin | null) => void;
  setPendingShopOrder: (accountId: Id, pending: PendingShopOrder | null) => void;
};
export type IdentityStore = IdentityState & IdentityActions;

/** Unsettled orders kept per browser; the oldest is dropped past this. */
const MAX_PENDING_SHOP_ORDERS = 5;

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}

// Identity is kept per browser and never reaches the server except as the proofs the API asks for.
// Persistence is rehydrated after mount so the server render and the first client render agree.
export const createIdentityStore = () =>
  createStore<IdentityStore>()(
    persist(
      (set) => ({
        hydrated: false,
        host: null,
        account: null,
        accountReady: false,
        hostRooms: {},
        guestSeats: {},
        guestName: "",
        pendingJoin: null,
        pendingTakeover: null,
        pendingShopOrders: {},
        setPendingTakeover: (pendingTakeover) => set({ pendingTakeover }),
        setHost: (host) => set({ host }),
        renewHost: (held, session) => set((s) => {
          if (s.host?.credential !== held.credential) return s;
          const profileChanged = s.host.displayName !== held.displayName || s.host.avatarKey !== held.avatarKey;
          return { host: profileChanged ? {
            ...s.host, credential: session.credential, expiresAt: session.expiresAt,
          } : session };
        }),
        setHostRoom: (roomId, room) => set((s) => ({ hostRooms: { ...s.hostRooms, [roomId]: room } })),
        forgetRoom: (roomId) => {
          clearRoster(roomId);
          set((s) => ({ hostRooms: without(s.hostRooms, roomId), guestSeats: without(s.guestSeats, roomId) }));
        },
        setGuestSeat: (roomId, seat) =>
          set((s) => ({ guestSeats: { ...s.guestSeats, [roomId]: seat }, guestName: seat.accountId ? s.guestName : seat.displayName })),
        setGuestName: (guestName) => set({ guestName }),
        setPendingJoin: (pendingJoin) => set({ pendingJoin }),
        setPendingShopOrder: (accountId, pending) => set((s) => {
          const rest = without(s.pendingShopOrders, accountId);
          if (!pending) return { pendingShopOrders: rest };
          const kept = Object.entries(rest).slice(1 - MAX_PENDING_SHOP_ORDERS);
          return { pendingShopOrders: { ...Object.fromEntries(kept), [accountId]: pending } };
        }),
      }),
      {
        name: IDENTITY_STORAGE_KEY,
        skipHydration: true,
        storage: createJSONStorage(() => localStorage),
        partialize: ({ host, hostRooms, guestSeats, guestName, pendingJoin, pendingTakeover, pendingShopOrders }) => ({
          host,
          hostRooms,
          guestSeats,
          guestName,
          pendingJoin,
          pendingTakeover,
          pendingShopOrders,
        }),
      },
    ),
  );

/** Drops the account the API rejected, so sign-in shows its form instead of sending the buyer straight back. */
export function dropRejectedAccount(identity: ReturnType<typeof createIdentityStore>, accountId: Id) {
  identity.setState((state) => (state.account?.accountId === accountId ? { account: null } : state));
}
