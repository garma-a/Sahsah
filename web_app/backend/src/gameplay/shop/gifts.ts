import { randomUUID } from "node:crypto";
import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { parsePhoneNumberFromString } from "libphonenumber-js/mobile";
import { accounts, paymentTransactions, tokenLedgerEntries, tokenOrders } from "../../database/schema/index.js";
import { requireState } from "../platform/problem.js";
import type { Tx } from "../platform/types.js";

export type Order = typeof tokenOrders.$inferSelect;

export function giftPhone(raw: string) {
  const digits = raw.trim().replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) % 16));
  const phone = parsePhoneNumberFromString(digits, { defaultCountry: "EG", extract: false });
  requireState(phone?.country === "EG" && phone.isValid() && phone.getType() === "MOBILE" && !phone.ext, "SHOP_GIFT_PHONE_INVALID", 400);
  return phone.number;
}

/** Serialize a checkout's unbound decision with verified sign-in/registration for the same phone. */
export async function lockGiftPhone(tx: Tx, phone: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(7391, hashtext(${phone}))`);
}

export async function creditOrder(tx: Tx, order: Pick<Order, "id" | "beneficiaryAccountId" | "tokenQuantity" | "settlementKind">) {
  if (!order.beneficiaryAccountId || !order.settlementKind) return;
  await tx.insert(tokenLedgerEntries).values({
    id: randomUUID(), accountId: order.beneficiaryAccountId, entryKind: "credit",
    amount: order.tokenQuantity, idempotencyKey: `order:${order.id}`, sourceOrderId: order.id,
    sourceOrderSettlementKind: order.settlementKind,
  }).onConflictDoNothing({ target: tokenLedgerEntries.sourceOrderId });
}

export async function claimGifts(tx: Tx, id: string, phone: string) {
  const [account] = await tx.select({ id: accounts.id }).from(accounts).where(and(
    eq(accounts.id, id), eq(accounts.phoneE164, phone), eq(accounts.state, "active"),
    sql`${accounts.phoneVerifiedAt} IS NOT NULL`,
  )).for("no key update");
  if (!account) return;
  // Reviewing a reversal never makes reversed funding eligible for delivery.
  const orders = await tx.update(tokenOrders).set({
    beneficiaryAccountId: id, recipientBoundAt: sql`clock_timestamp()`,
  }).where(and(
    eq(tokenOrders.recipientPhoneE164, phone), isNull(tokenOrders.beneficiaryAccountId), ne(tokenOrders.buyerAccountId, id),
    ne(tokenOrders.paymentState, "cancelled"),
    or(isNull(tokenOrders.settlementPaymentTransactionId), sql`EXISTS (
      SELECT 1 FROM ${paymentTransactions} p WHERE p.id = ${tokenOrders.settlementPaymentTransactionId}
      AND p.last_verification_event_id = ${tokenOrders.settlementVerificationEventId}
      AND p.outcome = 'succeeded' AND p.refunded_minor = 0
      AND NOT EXISTS (
        SELECT 1 FROM ${paymentTransactions} action WHERE action.order_id = p.order_id
        AND action.parent_transaction_id = p.id
        AND action.transaction_kind IN ('refund', 'void') AND action.outcome = 'voided'
      )
    )`),
  )).returning();
  for (const order of orders) await creditOrder(tx, order);
}
