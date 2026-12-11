import { randomUUID } from "node:crypto";
import { and, eq, isNull, ne, not, or, sql, type SQLWrapper } from "drizzle-orm";
import { parsePhoneNumberFromString } from "libphonenumber-js/mobile";
import { accounts, paymentAttempts, paymentEvents, paymentProviderReferences, paymentTransactions, tokenLedgerEntries, tokenOrders } from "../../database/schema/index.js";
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

// Call under the gift phone and order locks for a delivery decision. Pass a
// qualified column or a bound parameter: the subqueries alias their own tables.
// Unresolved evidence is a reversal-shaped observation still awaiting an
// authenticated answer (an early callback joins once its provider order is
// stored), an authenticated child action of unknown kind, or a pending refund/void.
export function pendingGiftReversal(orderId: SQLWrapper) {
  const credible = sql`e.verified_facts->>'reversalCandidate' = 'true' AND e.verified_facts->>'currency' = 'EGP'
      AND e.verified_facts->>'integrationId' = ANY(a.allowed_integration_ids)`;
  // Mapped evidence is found by attempt; unmapped callbacks only through the pending-work index.
  return sql<boolean>`(EXISTS (
    SELECT 1 FROM ${paymentAttempts} a JOIN ${paymentEvents} e ON e.attempt_id = a.id
    WHERE a.order_id = ${orderId} AND ${credible}
      AND (e.state = 'queued' OR (e.state = 'needs_review'
        AND e.last_error_code IN ('payment_evidence_unresolved', 'unverified_payment_action')))
  ) OR EXISTS (
    SELECT 1 FROM ${paymentAttempts} a
    JOIN ${paymentProviderReferences} r ON r.attempt_id = a.id AND r.reference_kind = 'order'
    JOIN ${paymentEvents} e ON e.attempt_id IS NULL AND (e.state = 'queued'
        OR (e.state = 'needs_review' AND e.last_error_code = 'payment_evidence_unresolved'))
      AND e.provider = r.provider AND e.environment = r.environment
      AND e.provider_namespace = r.provider_namespace AND e.provider_order_reference = r.provider_reference
    WHERE a.order_id = ${orderId} AND ${credible}
  ) OR EXISTS (
    SELECT 1 FROM ${paymentTransactions} pr
    WHERE pr.order_id = ${orderId} AND pr.transaction_kind IN ('refund', 'void') AND pr.outcome = 'pending'
  ))`;
}

export function confirmedGiftReversal(orderId: SQLWrapper, fundingId: SQLWrapper) {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM ${paymentTransactions} p
    WHERE p.order_id = ${orderId} AND p.outcome = 'voided'
      AND (${fundingId} IS NULL OR p.id = ${fundingId} OR p.parent_transaction_id = ${fundingId}
        OR p.id = (SELECT f.parent_transaction_id FROM ${paymentTransactions} f WHERE f.id = ${fundingId})
        OR p.parent_transaction_id = (SELECT f.parent_transaction_id FROM ${paymentTransactions} f WHERE f.id = ${fundingId}))
  )`;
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
    or(isNull(tokenOrders.settlementPaymentTransactionId), and(
      not(pendingGiftReversal(tokenOrders.id)),
      not(confirmedGiftReversal(tokenOrders.id, tokenOrders.settlementPaymentTransactionId)),
      sql`EXISTS (
      SELECT 1 FROM ${paymentTransactions} p WHERE p.id = ${tokenOrders.settlementPaymentTransactionId}
      AND p.last_verification_event_id = ${tokenOrders.settlementVerificationEventId}
      AND p.outcome = 'succeeded' AND p.refunded_minor = 0
    )`)),
  )).returning();
  for (const order of orders) await creditOrder(tx, order);
}
