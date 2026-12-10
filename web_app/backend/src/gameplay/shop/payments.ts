import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { and, desc, eq, inArray, isNull, like, lte, or, sql } from "drizzle-orm";
import { DatabaseService } from "../../database/database.module.js";
import {
  accounts, paymentAttempts, paymentEvents, paymentProviderReferences, paymentReconciliationCases,
  paymentTransactions, promotions, promoUsages, tokenLedgerEntries, tokenOrders,
} from "../../database/schema/index.js";
import type { Contract } from "../contract.js";
import { log } from "../platform/logging.js";
import { requireState } from "../platform/problem.js";
import type { Actor, Tx } from "../platform/types.js";
import { creditOrder, lockGiftPhone } from "./gifts.js";
import { Paymob, sha256, type PaymobTransaction } from "./paymob.js";

type Attempt = typeof paymentAttempts.$inferSelect;
type Evidence = { transaction: PaymobTransaction; fingerprint?: Buffer };
type FollowUp = { orderId: string; attemptId: string; eventId: string; transactionId: string; type: string };
type Payment = typeof paymentTransactions.$inferSelect;
const a = paymentAttempts, r = paymentProviderReferences, e = paymentEvents, p = paymentTransactions;
const now = sql<string>`clock_timestamp()`;
const inquiryRequired = "inquiry_required:";
const namespaceOf = (providerNamespace: string) => ({ provider: "paymob", environment: "test" as const, providerNamespace });

export async function lockOrderAccounts(tx: Tx, buyer: string, recipient: string | null) {
  return tx.select().from(accounts).where(inArray(accounts.id, recipient ? [buyer, recipient] : [buyer]))
    .orderBy(accounts.id).for("no key update");
}

function outcome(t: PaymobTransaction): Payment["outcome"] {
  if (t.pending) return "pending";
  if (!t.success || t.error_occured) return "failed";
  if (t.is_voided || t.is_refunded || t.is_refund || t.is_void || t.refunded_amount_cents) return "voided";
  if (t.is_auth) return "authorized";
  return "succeeded";
}

async function review(tx: Tx, type: string, eventId: string, attempt?: Pick<Attempt, "id" | "orderId">, payment?: Payment, details = {}) {
  await tx.insert(paymentReconciliationCases).values({
    id: randomUUID(), caseKey: `${type}:${eventId}`, caseType: type, paymentEventId: eventId,
    orderId: attempt?.orderId, attemptId: attempt?.id, transactionId: payment?.id, openedAt: now, details,
  }).onConflictDoNothing();
}

@Injectable()
export class ShopPayments {
  constructor(private readonly database: DatabaseService, private readonly paymob: Paymob) {}

  private async providerOrder(attempt: Attempt) {
    const [reference] = await this.database.db.select({ id: r.providerReference }).from(r)
      .where(and(eq(r.attemptId, attempt.id), eq(r.referenceKind, "order"))).limit(1);
    return reference?.id;
  }

  async createCheckout(attempt: Attempt, order: { id: string; amount: number }, buyer: { phone: string; name: string }) {
    let created;
    try {
      created = await this.paymob.create(order, attempt.specialReference, buyer);
    } catch {
      // Even a lost response can leave a Paymob intention. Never recreate it on replay.
      await this.database.db.update(a).set({ state: "unknown" })
        .where(and(eq(a.id, attempt.id), eq(a.state, "initializing")));
      log.warn("shop.paymob.intention", { code: "PAYMOB_INTENTION_OUTCOME_UNKNOWN" });
      return;
    }
    const ciphertext = this.paymob.seal(attempt.id, created.client_secret);
    await this.database.transaction(async (tx) => {
      const scope = namespaceOf(attempt.providerNamespace);
      await tx.insert(r).values([
        { ...scope, attemptId: attempt.id, orderId: order.id, referenceKind: "order", providerReference: created.intention_order_id },
        { ...scope, attemptId: attempt.id, orderId: order.id, referenceKind: "intention", providerReference: created.id },
      ]).onConflictDoNothing();
      const [mapped] = await tx.select({ id: r.attemptId }).from(r).where(and(
        eq(r.provider, scope.provider), eq(r.environment, scope.environment), eq(r.providerNamespace, scope.providerNamespace),
        eq(r.referenceKind, "order"), eq(r.providerReference, created.intention_order_id),
      ));
      requireState(mapped?.id === attempt.id, "SERVICE_UNAVAILABLE", 503);
      await tx.update(a).set({
        state: sql`CASE WHEN ${a.state} = 'paid' THEN 'paid'::payment_attempt_state ELSE 'ready'::payment_attempt_state END`,
        checkoutCredentialsCiphertext: ciphertext, encryptionKeyVersion: 1,
      }).where(eq(a.id, attempt.id));
    });
  }

  async callback(body: unknown, signature: unknown) {
    const evidence = this.paymob.callback(body, signature);
    requireState(evidence, "PAYMOB_INVALID_SIGNATURE", 401);
    const followUp = await this.process(evidence);
    if (typeof followUp === "object") {
      // A signed callback can arrive right after a poll, so it bypasses the polling
      // cooldown. It stays queued until Paymob's own retries reach an inquiry result.
      const confirmed = await this.inquire(followUp.orderId, followUp);
      requireState(confirmed !== undefined, "SERVICE_UNAVAILABLE", 503);
      await this.database.transaction(async (tx) => {
        const [queued] = await tx.update(e).set(confirmed
          ? { state: "ignored", lastErrorCode: null, processedAt: now }
          : { state: "needs_review", lastErrorCode: followUp.type })
          .where(and(eq(e.id, followUp.eventId), eq(e.state, "queued"))).returning({ id: e.id });
        // The inquiry authenticated another transaction, so this callback's own facts need staff review.
        if (queued && !confirmed) await review(tx, followUp.type, followUp.eventId, { id: followUp.attemptId, orderId: followUp.orderId });
      });
    }
  }

  async redirect(orderId: string, query: Record<string, unknown>) {
    requireState(this.paymob.signedReturn(query), "PAYMOB_INVALID_SIGNATURE", 401);
    // The path's local order ID is a presentation hint. Forward no provider-supplied values.
    return `${this.paymob.config!.returnBase}/tokens/checkout?order=${orderId}`;
  }

  private async inquire(orderId: string, followUp?: FollowUp) {
    const config = this.paymob.config;
    if (!config?.apiKey) return;
    // A durable per-attempt claim bounds HTTP work across polls, tabs and API restarts.
    const [attempt] = await this.database.db.update(a).set({ lastInquiredAt: now }).where(and(
      eq(a.orderId, orderId), eq(a.providerNamespace, config.namespace), eq(a.environment, "test"),
      followUp ? undefined : inArray(a.state, ["initializing", "ready", "unknown"]),
      followUp ? undefined : or(isNull(a.lastInquiredAt), lte(a.lastInquiredAt, sql`clock_timestamp() - interval '15 seconds'`)),
    )).returning();
    if (!attempt) return;
    const providerOrder = await this.providerOrder(attempt);
    let transaction;
    try {
      transaction = await this.paymob.inquire(attempt.specialReference, providerOrder);
    } catch {
      log.info("shop.paymob.inquiry", { code: "PAYMOB_INQUIRY_UNAVAILABLE" });
      return;
    }
    const result = await this.process({ transaction }, attempt, providerOrder);
    // A follow-up is confirmed only when the inquiry authenticated that same transaction.
    return result === true && (!followUp || followUp.transactionId === transaction.id);
  }

  async status(actor: Actor, orderId: string): Promise<Contract<"ShopOrderStatus">> {
    requireState(actor.account, "UNAUTHENTICATED", 401);
    const db = this.database.db;
    const owner = actor.account.accountId;
    const read = () => db.select({
      id: tokenOrders.id, paymentState: tokenOrders.paymentState, kind: tokenOrders.orderKind,
      recipientPhone: tokenOrders.recipientPhoneE164, tokensCredited: tokenLedgerEntries.amount, balance: accounts.tokenBalance,
    }).from(tokenOrders).innerJoin(accounts, eq(accounts.id, tokenOrders.buyerAccountId))
      .leftJoin(tokenLedgerEntries, eq(tokenLedgerEntries.sourceOrderId, tokenOrders.id))
      .where(and(eq(tokenOrders.id, orderId), eq(tokenOrders.buyerAccountId, owner), eq(tokenOrders.purchaseChannel, "paymob"), eq(accounts.state, "active")));
    let [order] = await read();
    requireState(order, "NOT_FOUND", 404);
    if (order.paymentState === "pending") {
      await this.inquire(orderId);
      [order] = await read();
      requireState(order, "NOT_FOUND", 404);
    }
    const base = { orderId, isGift: order.kind === "gift",
      ...(order.kind === "gift" ? { giftCredited: order.tokensCredited !== null } : {}),
      ...(order.recipientPhone ? { recipientPhone: order.recipientPhone } : {}) };
    const [open] = await db.select({ id: paymentReconciliationCases.id }).from(paymentReconciliationCases)
      .where(and(eq(paymentReconciliationCases.orderId, orderId), eq(paymentReconciliationCases.state, "open"))).limit(1);
    const credit = order.kind === "personal" && order.tokensCredited !== null
      ? { tokensCredited: order.tokensCredited, balance: order.balance } : {};
    if (open) return { ...base, ...credit, status: "needs_review" };
    if (order.paymentState === "paid" || order.paymentState === "not_required")
      return { ...base, ...credit, status: "paid" };
    if (order.paymentState === "cancelled") {
      const attempts = await db.select({ state: a.state }).from(a).where(eq(a.orderId, orderId));
      const closed = attempts.length > 0 && attempts.every(({ state }) => state === "closed_unpaid");
      return { ...base, status: closed ? "failed" : "needs_review" };
    }
    const [latest] = await db.select({ outcome: p.outcome }).from(p)
      .where(and(eq(p.orderId, orderId), inArray(p.transactionKind, ["payment", "capture"])))
      .orderBy(desc(p.createdAt), desc(p.id)).limit(1);
    const [attempt] = await db.select().from(a).where(eq(a.orderId, orderId))
      .orderBy(desc(a.createdAt), desc(a.id)).limit(1);
    const checkoutUrl = attempt && this.paymob.checkoutUrl(attempt);
    return { ...base, status: latest?.outcome === "failed" ? "declined" : "pending", ...(checkoutUrl ? { checkoutUrl } : {}) };
  }

  private async process(evidence: Evidence, inquiry?: Attempt, providerOrder?: string): Promise<FollowUp | true | void> {
    const config = this.paymob.config!;
    const scope = namespaceOf(config.namespace);
    const { transaction: t, fingerprint } = evidence;
    const observed = outcome(t);
    const facts = {
      id: t.id, orderId: t.order.id, integrationId: t.integration_id, amountMinor: t.amount_cents,
      currency: t.currency, outcome: observed, standalone: t.is_standalone_payment,
      capture: t.is_capture, parent: t.has_parent_transaction, refunded: t.is_refunded,
      voided: t.is_voided, ...(fingerprint ? {} : {
        refundedMinor: t.refunded_amount_cents ?? 0, parentTransaction: t.parent_transaction ?? null,
        refundAction: t.is_refund ?? false, voidAction: t.is_void ?? false,
      }),
    };
    return this.database.transaction(async (tx) => {
      const byReference = and(eq(r.provider, scope.provider), eq(r.environment, scope.environment),
        eq(r.providerNamespace, scope.providerNamespace), eq(r.referenceKind, "order"), eq(r.providerReference, t.order.id));
      const [mapping] = await tx.select().from(r).where(byReference);
      let attempt = inquiry;
      if (!attempt && mapping) [attempt] = await tx.select().from(a).where(eq(a.id, mapping.attemptId));
      const correlationMismatch = !!inquiry && (providerOrder
        ? providerOrder !== t.order.id
        : t.order.merchant_order_id !== inquiry.specialReference || (!!mapping && mapping.attemptId !== inquiry.id));
      const factsHash = sha256(JSON.stringify({ ...facts, correlationMismatch }));
      let lockedOrder;
      let beneficiary;
      if (attempt) {
        const [target] = await tx.select().from(tokenOrders).where(eq(tokenOrders.id, attempt.orderId));
        if (target) {
          if (target.recipientPhoneE164) await lockGiftPhone(tx, target.recipientPhoneE164);
          // A claim can bind the gift while we wait for the phone lock.
          const [current] = await tx.select().from(tokenOrders).where(eq(tokenOrders.id, target.id));
          if (current) {
            const players = await lockOrderAccounts(tx, current.buyerAccountId, current.beneficiaryAccountId);
            beneficiary = players.find((account) => account.id === current.beneficiaryAccountId);
            [lockedOrder] = await tx.select().from(tokenOrders).where(eq(tokenOrders.id, target.id)).for("no key update");
          }
        }
      }
      if (inquiry) {
        const [latest] = await tx.select({ hash: e.factsHash, state: e.state }).from(e).where(eq(e.attemptId, inquiry.id))
          .orderBy(desc(e.verifiedAt), desc(e.id)).limit(1);
        if (latest?.hash.equals(factsHash)) return latest.state === "processed" || latest.state === "ignored" ? true : undefined;
      }
      const eventId = randomUUID();
      const [event] = await tx.insert(e).values({
        ...scope, configurationKey: attempt?.configurationKey ?? config.configurationKey, id: eventId,
        verificationMethod: fingerprint ? "hmac_callback" : "authenticated_inquiry",
        notificationType: fingerprint ? "TRANSACTION" : null, fingerprint, factsHash, verifiedFacts: facts,
        attemptId: attempt?.id, providerTransactionId: t.id, providerOrderReference: t.order.id,
        observedPaymentOutcome: observed, receivedAt: sql`statement_timestamp()`, verifiedAt: sql`statement_timestamp()`,
      }).onConflictDoNothing().returning({ verifiedAt: e.verifiedAt });
      if (!event) {
        if (!fingerprint || !attempt) return;
        const [queued] = await tx.select({ id: e.id, type: sql<string>`${e.lastErrorCode}` }).from(e).where(and(
          eq(e.provider, scope.provider), eq(e.environment, scope.environment), eq(e.providerNamespace, scope.providerNamespace),
          eq(e.fingerprint, fingerprint), eq(e.attemptId, attempt.id), eq(e.state, "queued"), like(e.lastErrorCode, `${inquiryRequired}%`),
        ));
        if (queued) return { orderId: attempt.orderId, attemptId: attempt.id, eventId: queued.id, transactionId: t.id, type: queued.type.slice(inquiryRequired.length) };
        return;
      }
      const exception = async (type: string) => {
        await tx.update(e).set({ state: "needs_review", lastErrorCode: type }).where(eq(e.id, eventId));
        await review(tx, type, eventId, attempt);
      };
      if (!attempt || !lockedOrder || correlationMismatch) return exception("unmatched_reference");
      if (inquiry && !mapping) {
        const [stored] = await tx.insert(r).values({ ...scope, attemptId: attempt.id, orderId: attempt.orderId,
          referenceKind: "order", providerReference: t.order.id }).onConflictDoNothing().returning();
        if (!stored) {
          const [existing] = await tx.select().from(r).where(byReference);
          if (existing?.attemptId !== attempt.id) return exception("unmatched_reference");
        }
      }
      const amount = BigInt(t.amount_cents);
      if (amount <= 0n) return exception("amount_currency_mismatch");
      const related = t.has_parent_transaction || t.is_capture || t.is_refund || t.is_void;
      const needsInquiry = async (type: string) => {
        if (!fingerprint || !config.apiKey) return exception(type);
        await tx.update(e).set({ lastErrorCode: inquiryRequired + type }).where(eq(e.id, eventId));
        return { orderId: attempt.orderId, attemptId: attempt.id, eventId, transactionId: t.id, type };
      };
      let parent: Payment | undefined;
      let kind: Payment["transactionKind"] = "payment";
      if (related) {
        if (inquiry && t.parent_transaction && t.parent_transaction !== t.id) {
          [parent] = await tx.select().from(p).where(and(eq(p.provider, scope.provider), eq(p.environment, scope.environment),
            eq(p.providerNamespace, scope.providerNamespace), eq(p.providerTransactionId, t.parent_transaction),
            eq(p.attemptId, attempt.id), eq(p.integrationId, t.integration_id), eq(p.currency, t.currency)));
          if (t.is_refund) kind = "refund";
          else if (t.is_void) kind = "void";
          else if (t.is_capture && parent?.outcome === "authorized") kind = "capture";
        }
        if (!parent || kind === "payment") {
          return needsInquiry("unverified_payment_action");
        }
      } else if (!t.is_standalone_payment && !t.is_auth && observed === "succeeded") {
        return needsInquiry("non_standalone_payment");
      }
      const identity = { ...scope, providerTransactionId: t.id };
      const byTransaction = and(eq(p.provider, scope.provider), eq(p.environment, scope.environment),
        eq(p.providerNamespace, scope.providerNamespace), eq(p.providerTransactionId, t.id));
      await tx.insert(p).values({ ...identity, id: randomUUID(), attemptId: attempt.id, orderId: attempt.orderId,
        integrationId: t.integration_id, amountMinor: amount, currency: t.currency, createdAt: event.verifiedAt,
        transactionKind: kind, parentTransactionId: parent?.id,
      }).onConflictDoNothing();
      const [payment] = await tx.select().from(p).where(byTransaction).for("no key update");
      if (!payment || payment.attemptId !== attempt.id || payment.currency !== t.currency ||
          payment.amountMinor !== amount || payment.integrationId !== t.integration_id || payment.transactionKind !== kind)
        return exception("conflicting_transaction");
      const finalizeEvent = (state: "processed" | "ignored") => tx.update(e).set({
        transactionId: payment.id, state, processedAt: now,
      }).where(eq(e.id, eventId));
      const refundOfOriginal = observed === "voided" && (kind === "payment" || kind === "capture")
        && (t.is_refunded || t.refunded_amount_cents);
      const captured = observed === "succeeded" || refundOfOriginal ? amount : payment.capturedMinor;
      const observedRefund = observed === "voided"
        ? t.refunded_amount_cents !== undefined ? BigInt(t.refunded_amount_cents) : t.is_refunded ? captured : 0n
        : 0n;
      const cappedRefund = observedRefund > captured ? captured : observedRefund;
      const refunded = cappedRefund > payment.refundedMinor ? cappedRefund : payment.refundedMinor;
      if ((payment.outcome === "voided" && (observed !== "voided" || refunded === payment.refundedMinor)) ||
          (payment.outcome === "succeeded" && observed !== "voided") ||
          (payment.outcome === "authorized" && observed !== "authorized" && observed !== "succeeded" && observed !== "voided") ||
          (payment.outcome === "failed" && observed === "pending")) {
        await finalizeEvent("ignored");
        return true;
      }
      await finalizeEvent("processed");
      await tx.update(p).set({
        outcome: observed, capturedMinor: captured, refundedMinor: refunded,
        lastVerifiedAt: event.verifiedAt, lastVerificationEventId: eventId,
      }).where(eq(p.id, payment.id));

      if (observed === "voided") {
        await review(tx, "payment_reversal", eventId, attempt, payment);
        return true;
      }
      if (kind === "refund" || kind === "void") return true;
      if (amount !== lockedOrder.totalMinor || t.currency !== lockedOrder.currency)
        return review(tx, "amount_currency_mismatch", eventId, attempt, payment);
      if (!attempt.allowedIntegrationIds.includes(t.integration_id))
        return review(tx, "unexpected_integration", eventId, attempt, payment);
      if (observed !== "succeeded") return true;
      if (lockedOrder.settlementKind) return review(tx, "second_successful_payment", eventId, attempt, payment);
      if (lockedOrder.beneficiaryAccountId && (!beneficiary || beneficiary.state === "deleted"))
        return review(tx, "beneficiary_unavailable", eventId, attempt, payment);
      const { id, appliedPromotionId } = lockedOrder;
      if (appliedPromotionId) {
        await tx.select({ id: promotions.id }).from(promotions).where(eq(promotions.id, appliedPromotionId)).for("no key update");
        const [usage] = await tx.select().from(promoUsages).where(eq(promoUsages.orderId, id));
        if (usage?.state === "released") await review(tx, "late_promo_settlement", eventId, attempt, payment, {
          prior_release: { releasedAt: usage.releasedAt, reason: usage.releaseReason, closureEventId: attempt.closureVerificationEventId },
        });
        await tx.update(promoUsages).set({ state: "consumed", consumedAt: now, releasedAt: null, releaseReason: null })
          .where(eq(promoUsages.orderId, id));
      }
      await tx.update(tokenOrders).set({
        paymentState: "paid", settlementKind: "payment", verifiedPaidAt: now, settledAt: now,
        settlementPaymentTransactionId: payment.id, settlementPaymentKind: kind, settlementVerificationEventId: eventId,
      }).where(eq(tokenOrders.id, id));
      await tx.update(a).set({ state: "paid", confirmedUnpaidAt: null, closureVerificationEventId: null }).where(eq(a.id, attempt.id));
      await creditOrder(tx, { ...lockedOrder, settlementKind: "payment" });
      return true;
    });
  }
}
