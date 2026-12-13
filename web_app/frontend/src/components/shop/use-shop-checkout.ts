"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/api/client";
import { getShopOrder, getShopQuote, placeShopOrder, shopOrderRequest } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import { isIdentityRejected, problemMessage } from "@/lib/api/problems";
import type { ShopCheckoutQuote, ShopPricing } from "@/lib/api/types";
import { newOperationId } from "@/lib/ids";
import { normalizePhoneNumber } from "@/lib/phone-number";
import { accountAuth, refreshAccount } from "@/lib/player-identity";
import { signInHref } from "@/lib/safe-link";
import { useSiteSettings } from "@/lib/use-site-settings";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import { dropRejectedAccount, type PendingShopOrder } from "@/stores/identity-store";

type AppliedCode = { code: string; fromLink: boolean };
type QuoteResult = { accountId: string; applied: AppliedCode | null; quantity: number; giftPhone: string | null } &
  ({ quote: ShopCheckoutQuote; issue?: never } | { issue: string; quote?: never });
type AcceptedOrder = { accountId: string; quote: ShopCheckoutQuote; balance?: number };

function returnToShop(quantity: number, code: string) {
  return signInHref(`/tokens?${new URLSearchParams({ code, quantity: String(quantity) })}`);
}

export function useShopCheckout(pricing: ShopPricing, initialCode: string, initialQuantity?: number) {
  const { bundleQuantities, minQuantity, maxQuantity, quotes } = pricing;
  const [quantity, setQuantity] = useState(initialQuantity ?? bundleQuantities[0] ?? minQuantity);
  const [code, setCode] = useState(initialCode);
  const [applied, setApplied] = useState<AppliedCode | null>(initialCode ? { code: initialCode, fromLink: true } : null);
  const [result, setResult] = useState<QuoteResult>();
  const [refreshQuote, setRefreshQuote] = useState(false);
  const [accepted, setAccepted] = useState<AcceptedOrder>();
  const [giftEnabled, setGiftEnabled] = useState(false);
  const [phone, setPhone] = useState("");
  const [issue, setIssue] = useState<string>();
  const [ordering, setOrdering] = useState(false);
  // The open order the buyer chose to leave payable; the next new order names it.
  // The newest open order when the open paid-order limit refused a new one.
  const [limitOrder, setLimitOrder] = useState<{ accountId: string; orderId: string }>();
  const clearIssue = () => {
    setIssue(undefined);
    setLimitOrder(undefined);
  };
  const [replacing, setReplacing] = useState<{ accountId: string; orderId: string }>();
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
  const parsedPhone = giftEnabled ? normalizePhoneNumber("EG", phone) : null;
  const giftPhone = parsedPhone?.startsWith("+20") ? parsedPhone : null;
  // While an order is pending, only a quote for that very order may be shown (another tab can change it).
  const current = result?.accountId === accountId && result?.applied === activeCode && result?.quantity === quantity
    && result?.giftPhone === giftPhone
    && (!pending || (result.quantity === pending.quantity && (result.applied?.code ?? "") === pending.promoCode)) ? result : undefined;
  const confirmation = accepted?.accountId === accountId ? accepted : undefined;
  const publicQuote = quotes.find((offer) => offer.quantity === quantity);
  const needsQuote = refreshQuote || giftEnabled || !!activeCode || publicQuote?.totalMinor === 0;
  const quoting = mode === "phone" && !!accountId && needsQuote && (!giftEnabled || !!giftPhone) && !pending && !current && !confirmation;
  const canOrder = mode === "phone" && accountReady && !confirmation &&
    (!!pending || !accountId || (!needsQuote || !!current?.quote) && (!giftEnabled || !!giftPhone));

  useEffect(() => {
    if (mode === "phone" && accountReady && !accountId && activeCode?.fromLink) {
      router.replace(returnToShop(quantity, activeCode.code));
    }
  }, [accountId, accountReady, activeCode, mode, quantity, router]);

  useEffect(() => {
    if (!quoting || !accountId) return;
    const account = identity.getState().account;
    if (!account || account.accountId !== accountId) return;
    const controller = new AbortController();
    const requested = { accountId, applied: activeCode, quantity, giftPhone };
    const timer = window.setTimeout(() => {
      void getShopQuote(accountAuth(account), {
        quantity, ...(activeCode ? { promoCode: activeCode.code } : {}),
        ...(giftPhone ? { gift: { phone: giftPhone } } : {}),
      }, controller.signal).then((quote) => {
        if (!controller.signal.aborted) setResult({ ...requested, quote });
      }).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && isIdentityRejected(error.code)) {
          dropRejectedAccount(identity, accountId);
          router.replace(returnToShop(quantity, activeCode?.code ?? ""));
          return;
        }
        const eligible = error instanceof ApiError && error.code === "PROMO_CODE_WRONG_QUANTITY" ? error.body?.eligibleQuantity : undefined;
        // Promo links without a bundle use the code's actual eligible quantity.
        if (activeCode?.fromLink && eligible !== undefined && Number.isInteger(eligible)
            && eligible >= minQuantity && eligible <= maxQuantity && eligible !== quantity
            && quotes.some((offer) => offer.quantity === eligible)) {
          setQuantity(eligible);
          setApplied({ code: activeCode.code, fromLink: false });
          return;
        }
        setResult({ ...requested, issue: messageOf(error) });
      });
    }, giftPhone ? 300 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [accountId, activeCode, giftPhone, identity, maxQuantity, minQuantity, quantity, quotes, quoting, router]);

  function apply() {
    if (!normalizedCode || mode !== "phone" || !accountReady || pending || submitting.current) return;
    if (!identity.getState().account) {
      router.push(returnToShop(quantity, normalizedCode));
      return;
    }
    clearIssue();
    setAccepted(undefined);
    setApplied({ code: normalizedCode, fromLink: false });
  }

  function editCode(value: string) {
    setCode(value);
    clearIssue();
    setAccepted(undefined);
    setApplied(null);
  }

  function selectQuantity(value: number) {
    const next = Math.min(maxQuantity, Math.max(minQuantity, value));
    if (next === quantity || submitting.current) return;
    setQuantity(next);
    clearIssue();
    setAccepted(undefined);
    if (activeCode?.fromLink) setApplied({ code: activeCode.code, fromLink: false });
  }

  function startNewOrder() {
    if (submitting.current || !accountId) return;
    const replaced = identity.getState().pendingShopOrders[accountId]?.orderId;
    try {
      identity.getState().setPendingShopOrder(accountId, null);
      if (replaced) setReplacing({ accountId, orderId: replaced });
    } catch {
      setIssue(problemMessage("SHOP_ORDER_STORAGE_UNAVAILABLE", 0));
    }
  }

  async function order() {
    const account = identity.getState().account;
    if (submitting.current || !canOrder) return;
    if (!account) {
      router.push(returnToShop(quantity, activeCode?.code ?? ""));
      return;
    }
    if (account.accountId !== accountId) return;
    const previous = identity.getState().pendingShopOrders[account.accountId] ?? null;
    const shownQuote = current?.quote ?? (publicQuote && { ...publicQuote, pricingVersion: pricing.pricingVersion });
    if (!previous && !shownQuote) return;
    const intent: PendingShopOrder = previous ?? {
      accountId: account.accountId, quantity, promoCode: activeCode?.code ?? "", operationId: newOperationId(),
      // Older API deployments did not accept expectedQuote.
      ...(pricing.bundles && shownQuote ? {
        expectedQuote: { pricingVersion: shownQuote.pricingVersion, totalMinor: shownQuote.totalMinor },
      } : {}),
      ...(giftPhone ? { gift: { phone: giftPhone } } : {}),
      ...(replacing?.accountId === account.accountId ? { replacesPendingOrderId: replacing.orderId } : {}),
    };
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
    clearIssue();
    try {
      if (intent.orderId) {
        // Resume the open order instead of creating another purchase.
        const status = await getShopOrder(accountAuth(account), intent.orderId);
        if (status.checkoutUrl) window.location.assign(status.checkoutUrl);
        else router.push(`/tokens/checkout?order=${intent.orderId}`);
        return;
      }
      try {
        if (!identity.persist) throw new Error("Storage unavailable");
        identity.getState().setPendingShopOrder(intent.accountId, intent);
      } catch {
        throw new ApiError(0, "SHOP_ORDER_STORAGE_UNAVAILABLE");
      }
      const receipt = await placeShopOrder(accountAuth(account), intent.operationId, shopOrderRequest(intent));
      setReplacing(undefined);
      if (receipt.paymentState === "pending" || receipt.paymentState === "cancelled") {
        // Keep the open order so returning to the shop resumes it.
        identity.getState().setPendingShopOrder(intent.accountId, { ...intent, orderId: receipt.orderId });
      } else {
        clearIntent();
      }
      if (receipt.checkoutUrl) {
        window.location.assign(receipt.checkoutUrl);
        return;
      }
      if (receipt.paymentState !== "not_required" || intent.gift) {
        router.push(`/tokens/checkout?order=${receipt.orderId}`);
        return;
      }
      const completion = { accountId: account.accountId, quote: receipt.quote };
      setQuantity(receipt.quote.quantity);
      setCode(intent.promoCode);
      setApplied(null);
      setAccepted(completion);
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
      if (error instanceof ApiError && error.code === "SHOP_PRICE_CHANGED") {
        clearIntent();
        setResult(undefined);
        setRefreshQuote(true);
        setIssue(messageOf(error));
        router.refresh();
        return;
      }
      if (error instanceof ApiError && error.code === "SHOP_ORDER_ALREADY_PENDING" && error.body?.orderId &&
          error.body.reason === "open_order_limit") {
        // A different purchase: this intent was refused, and the named order is not it.
        clearIntent();
        setIssue(problemMessage("SHOP_OPEN_ORDER_LIMIT", 409));
        setLimitOrder({ accountId: intent.accountId, orderId: error.body.orderId });
        return;
      }
      if (error instanceof ApiError && error.code === "SHOP_ORDER_ALREADY_PENDING" && error.body?.orderId) {
        try {
          identity.getState().setPendingShopOrder(intent.accountId, { ...intent, orderId: error.body.orderId });
        } catch {
          // The original order is still recoverable through its status page.
        }
        router.push(`/tokens/checkout?order=${error.body.orderId}`);
        return;
      }
      // A server refusal settles this intent, as does an unavailable promo service, which refuses before any write.
      // Other service failures, timeouts and network errors may have lost a committed response, so they keep the key.
      const refused = error instanceof ApiError && error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status);
      if (!intent.orderId && error instanceof ApiError && (refused || (error.status === 503 && error.code === "SHOP_PROMO_UNAVAILABLE"))) {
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
    pending, quoting, ordering, confirmation, canOrder, signedIn: !!accountId,
    giftEnabled: !!pending?.gift || giftEnabled, phone: pending?.gift?.phone ?? phone,
    setGiftEnabled: (enabled: boolean) => { setGiftEnabled(enabled); clearIssue(); setAccepted(undefined); },
    setPhone: (value: string) => { setPhone(value); clearIssue(); setAccepted(undefined); },
    issue: issue ?? current?.issue ??
      (giftEnabled && phone && !giftPhone ? problemMessage("SHOP_GIFT_PHONE_INVALID", 400) : undefined),
    startNewOrder,
    limitOrderId: limitOrder?.accountId === accountId ? limitOrder?.orderId : undefined,
    quote: confirmation?.quote ?? current?.quote, needsQuote, mode, accountReady, apply, editCode, selectQuantity, order,
  };
}
