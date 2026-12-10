"use client";

import type { Auth } from "@/lib/api/client";
import { getMe } from "@/lib/api/endpoints";
import type { IdentityMode, SignedInAccount } from "@/lib/api/types";
import { firebaseAccountAuth } from "@/lib/firebase-session";
import { useSiteSettings } from "@/lib/use-site-settings";
import { useIdentity } from "@/providers/game-store-provider";
import type { AccountSummary, createIdentityStore, IdentityStore } from "@/stores/identity-store";

export function playerIdentity(state: IdentityStore, mode?: IdentityMode) {
  return mode === "preview" ? state.host : mode === "phone" ? state.account : null;
}

export function usePlayerIdentity() {
  const mode = useSiteSettings()?.identityMode;
  return useIdentity((state) => playerIdentity(state, mode));
}

export function accountAuth(player: { accountId: string; credential?: string }): Extract<Auth, { kind: "account" }> {
  return player.credential !== undefined
    ? { kind: "account", credential: player.credential }
    : firebaseAccountAuth(player.accountId);
}

export function accountSummary({ accountId, displayName, avatarKey, tokenBalance }: SignedInAccount): AccountSummary {
  return { accountId, displayName, avatarKey, tokenBalance };
}

/** Re-reads `/me` for the signed-in account (e.g. after Start spends a token). A failed read keeps what is shown. */
export async function refreshAccount(identity: ReturnType<typeof createIdentityStore>) {
  const current = identity.getState().account;
  if (!current) return;
  try {
    const me = await getMe(firebaseAccountAuth(current.accountId));
    if (identity.getState().account?.accountId === me.accountId) {
      identity.setState({ account: accountSummary(me) });
      return me.tokenBalance;
    }
  } catch {
    // The balance stays as last read; the next sign-in check or page load reads it again.
  }
}
