"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Button from "@/components/ui/button";
import StatusCard from "@/components/ui/status-card";
import { ApiError } from "@/lib/api/client";
import { getShopOrder } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import { isIdentityRejected } from "@/lib/api/problems";
import type { ShopOrderStatus } from "@/lib/api/types";
import { formatScore } from "@/lib/format";
import { accountAuth, refreshAccount } from "@/lib/player-identity";
import { signInHref } from "@/lib/safe-link";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import { dropRejectedAccount } from "@/stores/identity-store";

const messages = {
  pending: ["بنتأكد من طلبك", "لسه مستنيين تأكيد الدفع. الحالة هتتحدّث هنا تلقائي."],
  declined: ["الدفع ما تمّش", "ممكن تكمّل الدفع من نفس الطلب. الحالة هتتحدّث هنا تلقائي."],
  paid: ["الطلب تم", "التوكنز اتضافت لحسابك."],
  failed: ["الدفع ما تمّش", "ممكن ترجع للمتجر وتبدأ طلب جديد."],
  needs_review: ["طلبك محتاج مراجعة", "في تفاصيل في عملية الدفع محتاجة مراجعة."],
} as const;

export default function CheckoutStatus({ orderId }: { orderId?: string }) {
  const identity = useIdentityApi();
  const accountId = useIdentity((s) => s.account?.accountId);
  const ready = useIdentity((s) => s.accountReady);
  const [result, setResult] = useState<{ owner: string; order: ShopOrderStatus }>();
  const [error, setError] = useState<{ owner: string; orderId: string; text: string; signIn: boolean }>();

  useEffect(() => {
    if (!ready || !orderId || !accountId) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function poll(id: string, owner: string) {
      const account = identity.getState().account;
      if (!account || account.accountId !== owner) return;
      try {
        const order = await getShopOrder(accountAuth(account), id, controller.signal);
        if (controller.signal.aborted) return;
        setError(undefined);
        setResult({ owner, order });
        const open = order.status === "pending" || order.status === "declined";
        // A paid gift awaiting its recipient's sign-in refreshes slowly until delivered or held.
        const awaitingClaim = order.status === "paid" && order.isGift && !order.giftCredited && !order.giftDeliveryBlocked;
        if (open || awaitingClaim) timer = window.setTimeout(() => void poll(id, owner), open ? 3000 : 15000);
        if (order.status !== "pending" && order.status !== "declined") {
          if (order.status === "paid" || order.status === "failed" || order.status === "needs_review") {
            const saved = identity.getState().pendingShopOrders[owner];
            if (saved?.orderId === id) {
              try {
                identity.getState().setPendingShopOrder(owner, null);
              } catch {
                // The saved reference still opens this same receipt.
              }
            }
          }
          if (order.balance !== undefined) void refreshAccount(identity);
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        const signIn = failure instanceof ApiError && isIdentityRejected(failure.code);
        if (signIn) dropRejectedAccount(identity, owner);
        setError({ owner, orderId: id, text: failure instanceof ApiError && failure.status === 404
          ? "الطلب ده مش موجود في حسابك." : messageOf(failure), signIn });
        if (!signIn && (!(failure instanceof ApiError) || failure.status === 0 || failure.status === 429 || failure.status >= 500)) {
          timer = window.setTimeout(() => void poll(id, owner), 5000);
        }
      }
    }
    void poll(orderId, accountId);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [accountId, identity, orderId, ready]);

  const signIn = orderId && ready && (!accountId ||
    (error?.owner === accountId && error?.orderId === orderId && error.signIn));
  const order = result?.owner === accountId && result?.order.orderId === orderId ? result?.order : undefined;
  const currentError = error?.owner === accountId && error?.orderId === orderId ? error : undefined;
  let title = "بنتحمّل حالة طلبك";
  let content: string = "ثواني وهنعرض حالة الطلب.";
  if (!orderId) {
    title = "رقم الطلب مش صحيح";
    content = "ارجع للمتجر عشان تبدأ طلب.";
  } else if (signIn) {
    title = "سجّل دخولك";
    content = "ادخل بالحساب اللي عملت منه الطلب عشان تشوف حالته.";
  } else if (currentError) {
    title = "حالة الطلب مش متاحة دلوقتي";
    content = currentError.text;
  } else if (order) {
    [title, content] = messages[order.status];
    if (order.isGift && order.giftDeliveryBlocked) {
      title = "توصيل الهدية متوقف";
      content = "التوكنز لسه ما وصلتش لصاحب الرقم.";
    } else if (order.status === "paid" && order.isGift) {
      const recipient = order.recipientPhone ? `\u2066${order.recipientPhone}\u2069` : "ده";
      content = order.giftCredited
        ? `وصلت التوكنز لصاحب الرقم ${recipient}.`
        : order.giftDeliveryBlocked === false
          ? `هتوصل التوكنز لصاحب الرقم ${recipient} أول ما يدخل.`
          : "التوكنز لسه ما وصلتش لصاحب الرقم.";
    } else if (order.balance !== undefined && order.tokensCredited !== undefined) {
      const credited = `اتضاف لحسابك ${formatScore(order.tokensCredited)} توكن. رصيدك دلوقتي ${formatScore(order.balance)} توكن.`;
      content = order.status === "needs_review" ? `${content} ${credited}` : credited;
    }
  }
  return (
    <div aria-live="polite">
      <StatusCard title={title} text={content}>
        {!signIn && order?.checkoutUrl && !order.giftDeliveryBlocked && (order.status === "pending" || order.status === "declined") && (
          <Button asChild variant="dark" size="sm">
            <a href={order.checkoutUrl}>كمّل الدفع</a>
          </Button>
        )}
        <Button asChild variant="dark" size="sm">
          <Link href={signIn ? signInHref(`/tokens/checkout?order=${orderId}`) : "/tokens"}>
            {signIn ? "سجّل دخولك" : order?.status === "failed" ? "ابدأ طلب جديد" : "ارجع للمتجر"}
          </Link>
        </Button>
      </StatusCard>
    </div>
  );
}
