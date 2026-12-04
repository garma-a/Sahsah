"use client";

import type { Auth } from "@/lib/api/client";
import type { IdentityMode } from "@/lib/api/types";
import { firebaseAccountAuth } from "@/lib/firebase-session";
import { useSiteSettings } from "@/lib/use-site-settings";
import { useIdentity } from "@/providers/game-store-provider";
import type { AccountSummary, HostIdentity, IdentityStore } from "@/stores/identity-store";

export function playerIdentity(state: IdentityStore, mode?: IdentityMode) {
  return mode === "preview" ? state.host : mode === "phone" ? state.account : null;
}

export function usePlayerIdentity() {
  const mode = useSiteSettings()?.identityMode;
  return useIdentity((state) => playerIdentity(state, mode));
}

export function accountAuth(player: AccountSummary | HostIdentity): Extract<Auth, { kind: "account" }> {
  return "credential" in player
    ? { kind: "account", credential: player.credential }
    : firebaseAccountAuth(player.accountId);
}
