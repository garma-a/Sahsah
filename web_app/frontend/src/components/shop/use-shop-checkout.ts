"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api/client";
import { getShopQuote, placeShopOrder } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import { isIdentityRejected } from "@/lib/api/problems";
import type { ShopCheckoutQuote, ShopPricing } from "@/lib/api/types";
import { newOperationId } from "@/lib/ids";
import { accountAuth, refreshAccount } from "@/lib/player-identity";
import { signInHref } from "@/lib/safe-link";
import { useSiteSettings } from "@/lib/use-site-settings";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";

type AppliedCode = { code: string; fromLink: boolean };
type QuoteResult = { accountId: string; applied: AppliedCode; quantity: number } &
  ({ quote: ShopCheckoutQuote; issue?: never } | { issue: string; quote?: never });
type AcceptedOrder = { accountId: string; quote: ShopCheckoutQuote; balance?: number };

/** Drops the account the API rejected, so sign-in shows its form instead of sending the buyer straight back. */
function dropRejectedAccount(identity: ReturnType<typeof useIdentityApi>, accountId: string) {
  identity.setState((state) => (state.account?.accountId === accountId ? { account: null } : state));
}

function returnToShop(quantity: number, code: string) {
  return signInHref(`/tokens?${new URLSearchParams({ code, quantity: String(quantity) })}`);
}

export function useShopCheckout(pricing: ShopPricing, initialCode: string, initialQuantity?: number) {
  const { bundleQuantities, minQuantity, maxQuantity } = pricing;
  const [quantity, setQuantity] = useState(initialQuantity ?? (bundleQuantities.includes(2) ? 2 : (bundleQuantities[0] ?? minQuantity)));
  const [code, setCode] = useState(initialCode);
  const [applied, setApplied] = useState<AppliedCode | null>(initialCode ? { code: initialCode, fromLink: true } : null);
  const [result, setResult] = useState<QuoteResult>();
  const [accepted, setAccepted] = useState<AcceptedOrder>();
  const [issue, setIssue] = useState<string>();
  const [ordering, setOrdering] = useState(false);
  const submitting = useRef(false);
  const identity = useIdentityApi();
  const accountId = useIdentity((state) => state.account?.accountId);
  const accountReady = useIdentity((state) => state.accountReady);
  const pendingOrders = useIdentity((state) => state.pendingShopOrders);
  const mode = useSiteSettings()?.identityMode;
  const router = useRouter();

  const pending = (accountId ? pendingOrders[accountId] : undefined) ?? null;
  const normalizedCode = code.trim().toUpperCase();
  const activeCode = applied?.code === normalizedCode ? applied : null;
  // While an order is pending, only a quote for that very order may be shown (another tab can change it).
  const current = result?.accountId === accountId && result?.applied === activeCode && result?.quantity === quantity
    && (!pending || (result.quantity === pending.quantity && result.applied.code === pending.promoCode)) ? result : undefined;
  const confirmation = accepted?.accountId === accountId ? accepted : undefined;
  const quoting = mode === "phone" && !!accountId && !!activeCode && !pending && !current && !confirmation;

  useEffect(() => {
    if (mode === "phone" && accountReady && !accountId && activeCode?.fromLink) {
      router.replace(returnToShop(quantity, activeCode.code));
    }
  }, [accountId, accountReady, activeCode, mode, quantity, router]);

  useEffect(() => {
    if (!quoting || !activeCode || !accountId) return;
    const account = identity.getState().account;
    if (!account || account.accountId !== accountId) return;
    const controller = new AbortController();
    const requested = { accountId, applied: activeCode, quantity };
    void getShopQuote(accountAuth(account), { quantity, promoCode: activeCode.code }, controller.signal).then((quote) => {
      if (!controller.signal.aborted) setResult({ ...requested, quote });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && isIdentityRejected(error.code)) {
        dropRejectedAccount(identity, accountId);
        router.replace(returnToShop(quantity, activeCode.code));
        return;
      }
      const eligible = error instanceof ApiError && error.code === "PROMO_CODE_WRONG_QUANTITY" ? error.body?.eligibleQuantity : undefined;
      // Promo links without a bundle use the code's actual eligible quantity.
      if (activeCode.fromLink && eligible !== undefined && [1, 2, 5].includes(eligible) && eligible !== quantity) {
        setQuantity(eligible);
        setApplied({ code: activeCode.code, fromLink: false });
        return;
      }
      setResult({ ...requested, issue: messageOf(error) });
    });
    return () => controller.abort();
  }, [accountId, activeCode, identity, quantity, quoting, router]);

  function apply() {
    if (!normalizedCode || mode !== "phone" || !accountReady || pending || submitting.current) return;
    if (!identity.getState().account) {
      router.push(returnToShop(quantity, normalizedCode));
      return;
    }
    setIssue(undefined);
    setAccepted(undefined);
    setApplied({ code: normalizedCode, fromLink: false });
  }

  function editCode(value: string) {
    setCode(value);
    setIssue(undefined);
    setAccepted(undefined);
    setApplied(null);
  }

  function selectQuantity(value: number) {
    const next = Math.min(maxQuantity, Math.max(minQuantity, value));
    if (next === quantity || submitting.current) return;
    setQuantity(next);
    setIssue(undefined);
    setAccepted(undefined);
    if (activeCode?.fromLink) setApplied({ code: activeCode.code, fromLink: false });
  }

  async function order() {
    const account = identity.getState().account;
    if (submitting.current || !account || account.accountId !== accountId) return;
    const previous = identity.getState().pendingShopOrders[account.accountId] ?? null;
    const intent = previous ?? (current?.quote?.totalMinor === 0 && activeCode && !confirmation
      ? { accountId: account.accountId, quantity, promoCode: activeCode.code, operationId: newOperationId() }
      : null);
    if (!intent) return;
    const clearIntent = () => {
      if (identity.getState().pendingShopOrders[intent.accountId]?.operationId !== intent.operationId) return;
      try {
        identity.getState().setPendingShopOrder(intent.accountId, null);
      } catch {
        // A retained copy can still safely replay the same receipt after a reload.
      }
    };

    submitting.current = true;
    setOrdering(true);
    setIssue(undefined);
    try {
      try {
        if (!identity.persist) throw new Error("Storage unavailable");
        identity.getState().setPendingShopOrder(intent.accountId, intent);
      } catch {
        throw new ApiError(0, "SHOP_ORDER_STORAGE_UNAVAILABLE");
      }
      const receipt = await placeShopOrder(accountAuth(account), intent.operationId, {
        quantity: intent.quantity, promoCode: intent.promoCode,
      });
      const completion = { accountId: account.accountId, quote: receipt.quote };
      setQuantity(receipt.quote.quantity);
      setCode(intent.promoCode);
      setApplied(null);
      setAccepted(completion);
      clearIntent();
      const balance = identity.getState().account?.accountId === account.accountId
        ? await refreshAccount(identity)
        : undefined;
      setAccepted({ ...completion, balance });
    } catch (error) {
      if (error instanceof ApiError && isIdentityRejected(error.code)) {
        // The saved order stays, so signing back in recovers its receipt.
        dropRejectedAccount(identity, account.accountId);
        router.replace(returnToShop(intent.quantity, intent.promoCode));
        return;
      }
      // A server refusal settles this intent, as does an unavailable promo service, which refuses before any write.
      // Other service failures, timeouts and network errors may have lost a committed response, so they keep the key.
      const refused = error instanceof ApiError && error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status);
      if (error instanceof ApiError && (refused || (error.status === 503 && error.code === "SHOP_PROMO_UNAVAILABLE"))) {
        clearIntent();
        setApplied(null);
      }
      setIssue(messageOf(error));
    } finally {
      submitting.current = false;
      setOrdering(false);
    }
  }

  return {
    quantity: pending?.quantity ?? quantity, code: pending?.promoCode ?? code,
    pending, quoting, ordering, confirmation, issue: issue ?? current?.issue,
    quote: confirmation?.quote ?? current?.quote, mode, accountReady, apply, editCode, selectQuantity, order,
  };
}
