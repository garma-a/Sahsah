import { randomUUID } from "node:crypto";
import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { and, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { DatabaseService } from "../../database/database.module.js";
import {
  accounts, paymentAttempts, paymentEvents, paymentProviderReferences, paymentReconciliationCases,
  paymentTransactions, promotions, promoUsages, tokenLedgerEntries, tokenOrders,
} from "../../database/schema/index.js";
import { uuid, type Contract } from "../contract.js";
import { log } from "../platform/logging.js";
import { requireState } from "../platform/problem.js";
import type { Actor, Tx } from "../platform/types.js";
import { confirmedGiftReversal, creditOrder, lockGiftPhone, pendingGiftReversal } from "./gifts.js";
import { Paymob, sha256, type PaymobTransaction } from "./paymob.js";

type Attempt = typeof paymentAttempts.$inferSelect;
type Receipt = typeof paymentEvents.$inferSelect;
type Cursor = { createdAt: string; id: string };
type Payment = typeof paymentTransactions.$inferSelect;
const a = paymentAttempts, r = paymentProviderReferences, e = paymentEvents, p = paymentTransactions;
const now = sql<string>`clock_timestamp()`;
const UNRESOLVED = "payment_evidence_unresolved";
const retryable = (receipt: Receipt) => receipt.state === "queued" ||
  (receipt.state === "needs_review" && receipt.lastErrorCode === UNRESOLVED);
const namespaceOf = (providerNamespace: string) => ({ provider: "paymob", environment: "test" as const, providerNamespace });

export async function lockOrderAccounts(tx: Tx, buyer: string, recipient: string | null) {
  return tx.select().from(accounts).where(inArray(accounts.id, recipient ? [buyer, recipient] : [buyer]))
    .orderBy(accounts.id).for("no key update");
}

function outcome(t: PaymobTransaction): Payment["outcome"] {
  if (t.pending) return "pending";
  if (!t.success || t.error_occured) return "failed";
  if (t.is_voided || t.is_refunded || t.is_refund || t.is_void || BigInt(t.refunded_amount_cents ?? 0) > 0n) return "voided";
  if (t.is_auth) return "authorized";
  return "succeeded";
}

function factsFor(t: PaymobTransaction) {
  const observed = outcome(t);
  return {
    id: t.id, orderId: t.order.id, integrationId: t.integration_id, amountMinor: t.amount_cents,
    currency: t.currency, outcome: observed, standalone: t.is_standalone_payment,
    capture: t.is_capture, parent: t.has_parent_transaction, refunded: t.is_refunded, voided: t.is_voided,
    reversalCandidate: observed !== "failed" && (observed === "voided" || t.is_refund === true ||
      t.is_void === true || (t.has_parent_transaction && !t.is_capture)),
  };
}

async function review(tx: Tx, type: string, eventId: string, attempt?: Pick<Attempt, "id" | "orderId">, payment?: Payment, details = {}) {
  await tx.insert(paymentReconciliationCases).values({
    id: randomUUID(), caseKey: `${type}:${eventId}`, caseType: type, paymentEventId: eventId,
    orderId: attempt?.orderId, attemptId: attempt?.id, transactionId: payment?.id, openedAt: now, details,
  }).onConflictDoNothing();
}

// Bind IDs as parameters: in a single-table select Drizzle leaves columns
// unqualified, which the helpers' subqueries would resolve to their own rows.
async function giftHold(tx: Tx, orderId: string, fundingId?: string) {
  const order = sql`${orderId}::uuid`;
  const [hold] = (await tx.execute<{ pending: boolean; reversed: boolean }>(sql`SELECT
    ${pendingGiftReversal(order)} AS pending,
    ${confirmedGiftReversal(order, fundingId ? sql`${fundingId}::uuid` : sql`NULL::uuid`)} AS reversed`)).rows;
  return hold;
}

@Injectable()
export class ShopPayments implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private recovery?: Promise<void>;
  private eventCursor?: Cursor;
  private lostCursor?: Cursor;
  private readyCursor?: Cursor;

  onModuleInit() {
    if (!this.paymob.config) return;
    this.timer = setInterval(() => {
      this.recovery ??= this.recover()
        .catch(() => log.warn("shop.paymob.recovery", { code: "PAYMOB_RECOVERY_FAILED" }))
        .finally(() => { this.recovery = undefined; });
    }, 30_000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.recovery;
  }

  private inNamespace(table: typeof a | typeof e | typeof r | typeof p) {
    return and(eq(table.provider, "paymob"), eq(table.environment, "test"),
      eq(table.providerNamespace, this.paymob.config!.namespace));
  }

  private async lockProviderOrder(tx: Tx, providerOrder: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(7392, hashtext(${this.paymob.config!.namespace + ":" + providerOrder}))`);
  }

  private async mapOrder(tx: Tx, orderId: string) {
    const [mapping] = await tx.select().from(r).where(and(this.inNamespace(r),
      eq(r.referenceKind, "order"), eq(r.providerReference, orderId)));
    return mapping;
  }

  private async lockOrder(tx: Tx, attempt: Attempt) {
    const [target] = await tx.select().from(tokenOrders).where(eq(tokenOrders.id, attempt.orderId));
    if (!target) return {};
    if (target.recipientPhoneE164) await lockGiftPhone(tx, target.recipientPhoneE164);
    const [current] = await tx.select().from(tokenOrders).where(eq(tokenOrders.id, target.id));
    if (!current) return {};
    const players = await lockOrderAccounts(tx, current.buyerAccountId, current.beneficiaryAccountId);
    const [order] = await tx.select().from(tokenOrders).where(eq(tokenOrders.id, target.id)).for("no key update");
    return { order, beneficiary: players.find((player) => player.id === current.beneficiaryAccountId) };
  }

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
      await this.lockProviderOrder(tx, created.intention_order_id);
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
    const { transaction: t, fingerprint } = evidence;
    const receipt = await this.database.transaction(async (tx) => {
      await this.lockProviderOrder(tx, t.order.id);
      const mapping = await this.mapOrder(tx, t.order.id);
      const [attempt] = mapping ? await tx.select().from(a).where(eq(a.id, mapping.attemptId)) : [];
      if (attempt) await this.lockOrder(tx, attempt);
      const facts = factsFor(t);
      const [saved] = await tx.insert(e).values({
        ...namespaceOf(this.paymob.config!.namespace), configurationKey: attempt?.configurationKey ?? this.paymob.config!.configurationKey,
        id: randomUUID(), verificationMethod: "hmac_callback", notificationType: "TRANSACTION", fingerprint,
        factsHash: sha256(JSON.stringify(facts)), verifiedFacts: facts, observedPaymentOutcome: facts.outcome,
        attemptId: attempt?.id, providerTransactionId: t.id, providerOrderReference: t.order.id,
        receivedAt: now, verifiedAt: now,
      }).onConflictDoNothing().returning();
      if (saved) return saved;
      const [existing] = await tx.select().from(e).where(and(this.inNamespace(e), eq(e.fingerprint, fingerprint)));
      return existing;
    });
    if (receipt && retryable(receipt))
      requireState(await this.retryReceipt(receipt), "SERVICE_UNAVAILABLE", 503);
  }

  private async retryReceipt(receipt: Receipt) {
    if (!receipt.providerTransactionId || !receipt.providerOrderReference) return false;
    let transaction;
    try {
      transaction = await this.paymob.inquireTransaction(receipt.providerTransactionId);
    } catch {
      log.info("shop.paymob.inquiry", { code: "PAYMOB_EXACT_INQUIRY_UNAVAILABLE" });
      return false;
    }
    // A response for another ID cannot resolve the requested transaction.
    if (transaction.id !== receipt.providerTransactionId) return false;
    if (await this.process(transaction, undefined, receipt)) return true;
    // A refund or void can arrive before its parent sale is recorded: look the
    // parent up exactly once, record it, then retry the child.
    const parentId = transaction.parent_transaction;
    if (!parentId || parentId === transaction.id ||
        !(transaction.has_parent_transaction || transaction.is_refund || transaction.is_void || transaction.is_capture)) return false;
    const [known] = await this.database.db.select({ id: p.id }).from(p)
      .where(and(this.inNamespace(p), eq(p.providerTransactionId, parentId))).limit(1);
    if (known) return false;
    const parent = await this.paymob.inquireTransaction(parentId).catch(() => {
      log.info("shop.paymob.inquiry", { code: "PAYMOB_EXACT_INQUIRY_UNAVAILABLE" });
    });
    if (!parent || parent.id !== parentId || parent.order.id !== transaction.order.id) return false;
    await this.process(parent);
    return this.process(transaction, undefined, receipt);
  }

  // Per pass: one exact lookup, one lost-intention inquiry and one inquiry for a
  // ready checkout whose callback may have been lost. Separate keyset cursors
  // give each list, and newer work within it, a turn.
  async recover() {
    if (!this.paymob.config) return;
    // Each list advances its cursor before working and fails on its own, so one
    // bad candidate can neither repeat every pass nor starve the other lists.
    for (const [code, step] of [
      ["PAYMOB_RECOVERY_RECEIPT_FAILED", () => this.recoverReceipt()],
      ["PAYMOB_RECOVERY_LOST_FAILED", () => this.recoverOrders(["initializing", "unknown"], "30 seconds", "lostCursor")],
      ["PAYMOB_RECOVERY_READY_FAILED", () => this.recoverOrders(["ready"], "1 minute", "readyCursor")],
    ] as const) {
      try {
        await step();
      } catch {
        log.warn("shop.paymob.recovery", { code });
      }
    }
  }

  private async recoverReceipt() {
    const cursor = this.eventCursor;
    // Escalated evidence keeps getting bounded retries so a later authenticated
    // lookup can still settle it; staff already have its case. Retries back off
    // with age using received_at alone: every pass for 10 minutes, then in a
    // 90-second window every 5 minutes up to an hour, every 30 minutes up to a
    // day, and every 2 hours after that.
    const age = sql`extract(epoch FROM clock_timestamp() - ${e.receivedAt})`;
    const [receipt] = await this.database.db.select().from(e).where(and(this.inNamespace(e),
      or(eq(e.state, "queued"), and(eq(e.state, "needs_review"), eq(e.lastErrorCode, UNRESOLVED),
        sql`${e.receivedAt} >= clock_timestamp() - interval '7 days'`)),
      lte(e.receivedAt, sql`clock_timestamp() - interval '15 seconds'`),
      sql`(${age} < 600 OR (${age} < 3600 AND mod(${age}, 300) < 90)
        OR (${age} < 86400 AND mod(${age}, 1800) < 90) OR mod(${age}, 7200) < 90)`,
      cursor && sql`(${e.receivedAt}, ${e.id}) > (${cursor.createdAt}, ${cursor.id})`,
    )).orderBy(e.receivedAt, e.id).limit(1);
    this.eventCursor = receipt && { createdAt: receipt.receivedAt, id: receipt.id };
    if (!receipt || await this.retryReceipt(receipt)) return;
    await this.database.transaction(async (tx) => {
      const [current] = await tx.select().from(e).where(and(eq(e.id, receipt.id), eq(e.state, "queued"),
        lte(e.receivedAt, sql`clock_timestamp() - interval '2 minutes'`))).for("no key update");
      if (!current) return;
      const [attempt] = current.attemptId ? await tx.select().from(a).where(eq(a.id, current.attemptId)) : [];
      await tx.update(e).set({ state: "needs_review", lastErrorCode: UNRESOLVED }).where(eq(e.id, current.id));
      await review(tx, UNRESOLVED, current.id, attempt);
    });
  }

  private async recoverOrders(states: Attempt["state"][], age: string, key: "lostCursor" | "readyCursor") {
    const order = tokenOrders;
    const cursor = this[key];
    const [candidate] = await this.database.db.select({ id: order.id, createdAt: order.createdAt }).from(order).where(and(
      eq(order.purchaseChannel, "paymob"), eq(order.paymentState, "pending"),
      lte(order.createdAt, sql`clock_timestamp() - ${age}::interval`),
      sql`${order.createdAt} >= clock_timestamp() - interval '24 hours'`,
      cursor && sql`(${order.createdAt}, ${order.id}) > (${cursor.createdAt}, ${cursor.id})`,
      sql`EXISTS (SELECT 1 FROM ${a} WHERE ${a.orderId} = ${order.id}
        AND ${this.inNamespace(a)} AND ${inArray(a.state, states)})`,
    )).orderBy(order.createdAt, order.id).limit(1);
    this[key] = candidate;
    if (candidate) await this.inquire(candidate.id, states);
  }

  // The browser return is presentation only: it records nothing and its HMAC is
  // advisory. The buyer always lands on the status page, which asks the server.
  redirect(orderId: string, query: Record<string, unknown>) {
    const config = this.paymob.config;
    requireState(config, "NOT_FOUND", 404);
    const parsed = uuid.safeParse(orderId);
    if (!parsed.success) return `${config.returnBase}/tokens`;
    if (!this.paymob.signedReturn(query)) log.info("shop.paymob.return", { code: "PAYMOB_RETURN_UNSIGNED" });
    // Forward no provider-supplied values.
    return `${config.returnBase}/tokens/checkout?order=${parsed.data.toLowerCase()}`;
  }

  private async inquire(orderId: string, recovering?: Attempt["state"][]) {
    // Only a lost intention is exceptional; an abandoned ready checkout is normal.
    const recoverLost = recovering?.includes("unknown") ?? false;
    const config = this.paymob.config;
    if (!config) return;
    const [attempt] = await this.database.db.update(a).set({ lastInquiredAt: now }).where(and(
      eq(a.orderId, orderId), this.inNamespace(a),
      inArray(a.state, recovering ?? ["initializing", "ready", "unknown"]),
      or(isNull(a.lastInquiredAt), lte(a.lastInquiredAt, sql`clock_timestamp() - interval '15 seconds'`)),
    )).returning();
    if (!attempt) return;
    const providerOrder = await this.providerOrder(attempt);
    const transaction = await this.paymob.inquire(attempt.specialReference, providerOrder).catch(() => {
      log.info("shop.paymob.inquiry", { code: "PAYMOB_INQUIRY_UNAVAILABLE" });
    });
    if (transaction) await this.process(transaction, attempt);
    if (recoverLost) await this.database.transaction(async (tx) => {
      const [unresolved] = await tx.select().from(a).where(and(eq(a.id, attempt.id), inArray(a.state, ["initializing", "unknown"]),
        lte(a.createdAt, sql`clock_timestamp() - interval '2 minutes'`))).for("no key update");
      if (!unresolved) return;
      await tx.insert(paymentReconciliationCases).values({
        id: randomUUID(), caseKey: `intention_outcome_unknown:${attempt.id}`, caseType: "intention_outcome_unknown",
        orderId, attemptId: attempt.id, openedAt: now,
      }).onConflictDoNothing();
    });
  }

  async status(actor: Actor, orderId: string): Promise<Contract<"ShopOrderStatus">> {
    requireState(actor.account, "UNAUTHENTICATED", 401);
    const db = this.database.db;
    const owner = actor.account.accountId;
    const read = () => db.select({
      id: tokenOrders.id, paymentState: tokenOrders.paymentState, kind: tokenOrders.orderKind,
      deliveryBlocked: sql<boolean>`${pendingGiftReversal(tokenOrders.id)} OR
        ${confirmedGiftReversal(tokenOrders.id, tokenOrders.settlementPaymentTransactionId)}`,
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
      ...(order.kind === "gift" ? { giftCredited: order.tokensCredited !== null, giftDeliveryBlocked: order.tokensCredited === null && order.deliveryBlocked } : {}),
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
    const [settledTx] = await db.select({ id: p.id }).from(p)
      .where(and(eq(p.orderId, orderId), inArray(p.outcome, ["succeeded", "voided"]))).limit(1);
    if (order.deliveryBlocked || settledTx) return { ...base, status: "needs_review" };
    const [attempt] = await db.select().from(a).where(eq(a.orderId, orderId))
      .orderBy(desc(a.createdAt), desc(a.id)).limit(1);
    const checkoutUrl = attempt && this.paymob.checkoutUrl(attempt);
    return { ...base, status: latest?.outcome === "failed" ? "declined" : "pending", ...(checkoutUrl ? { checkoutUrl } : {}) };
  }

  private async process(t: PaymobTransaction, inquiry?: Attempt, source?: Receipt): Promise<boolean> {
    const config = this.paymob.config!;
    const scope = namespaceOf(config.namespace);
    const facts = {
      ...factsFor(t), refundedMinor: t.refunded_amount_cents ?? "0", parentTransaction: t.parent_transaction ?? null,
      refundAction: t.is_refund ?? false, voidAction: t.is_void ?? false,
    };
    const observed = facts.outcome;
    return this.database.transaction(async (tx) => {
      const expectedOrder = source?.providerOrderReference ?? t.order.id;
      await this.lockProviderOrder(tx, expectedOrder);
      const mapping = await this.mapOrder(tx, expectedOrder);
      const [mapped] = mapping ? await tx.select().from(a).where(eq(a.id, mapping.attemptId)) : [];
      const [byMerchant] = !mapped && !inquiry && t.order.merchant_order_id
        ? await tx.select().from(a).where(and(this.inNamespace(a), eq(a.specialReference, t.order.merchant_order_id)))
        : [];
      const attempt = inquiry ?? mapped ?? byMerchant;
      const { order: lockedOrder, beneficiary } = attempt ? await this.lockOrder(tx, attempt) : {};
      const [queued] = source ? await tx.select().from(e).where(eq(e.id, source.id)).for("no key update") : [];
      if (source && !(queued && retryable(queued))) return true;
      const finishSource = async (type?: string) => {
        if (!queued) return;
        await tx.update(e).set({
          attemptId: attempt?.id, state: type ? "needs_review" : "ignored",
          lastErrorCode: type ?? null, processedAt: type ? null : now,
        }).where(eq(e.id, queued.id));
        if (type) await review(tx, type, queued.id, attempt);
      };
      if (expectedOrder !== t.order.id || (queued &&
          (queued.verifiedFacts.integrationId !== t.integration_id || queued.verifiedFacts.currency !== t.currency ||
           queued.verifiedFacts.amountMinor !== t.amount_cents))) {
        await finishSource("conflicting_callback_inquiry");
        return true;
      }
      if (!attempt || !lockedOrder) {
        if (!queued) return false;
        const [inflight] = await tx.select({ id: a.id }).from(a).where(and(
          this.inNamespace(a),
          or(eq(a.state, "initializing"), eq(a.state, "unknown")),
          sql`${a.createdAt} >= clock_timestamp() - interval '2 minutes'`,
        )).limit(1);
        const [fresh] = inflight ? await tx.select({ id: e.id }).from(e)
          .where(and(eq(e.id, queued.id), sql`${e.receivedAt} > clock_timestamp() - interval '2 minutes'`)) : [];
        if (fresh) return false;
        await finishSource("unmatched_reference");
        return true;
      }
      const storedOrder = await tx.select({ id: r.providerReference }).from(r)
        .where(and(eq(r.attemptId, attempt.id), eq(r.referenceKind, "order"))).limit(1);
      if (mapping ? mapping.attemptId !== attempt.id
        : storedOrder.length || t.order.merchant_order_id !== attempt.specialReference) {
        if (queued) await finishSource("unmatched_reference");
        return !!queued;
      }
      if (!mapping) await tx.insert(r).values({ ...scope, attemptId: attempt.id, orderId: attempt.orderId,
        referenceKind: "order", providerReference: t.order.id });
      if (queued && !queued.attemptId)
        await tx.update(e).set({ attemptId: attempt.id }).where(eq(e.id, queued.id));

      // Incomplete responses cannot retire a completed observation. A terminal
      // failed reversal action, however, supplies no basis for a delivery hold.
      if (queued?.verifiedFacts.parent === true && !t.has_parent_transaction && !t.parent_transaction &&
          !t.is_capture && !t.is_refund && !t.is_void && observed !== "pending") {
        await finishSource("unmatched_payment_parent");
        return true;
      }
      if (queued?.verifiedFacts.reversalCandidate === true && !facts.reversalCandidate && observed !== "failed")
        return false;
      // A stale pending lookup cannot retire a completed callback. A genuinely
      // pending reversal is recorded below and holds first gift delivery.
      if (queued && observed === "pending" && queued.observedPaymentOutcome !== "pending") return false;
      if (queued?.observedPaymentOutcome === "succeeded" && observed === "failed" &&
          queued.verifiedFacts.reversalCandidate !== true) return false;

      let parent: Payment | undefined;
      let kind: Payment["transactionKind"] = "payment";
      const related = t.has_parent_transaction || t.is_capture || t.is_refund || t.is_void;
      if (related && t.parent_transaction && t.parent_transaction !== t.id) {
        [parent] = await tx.select().from(p).where(and(this.inNamespace(p), eq(p.providerTransactionId, t.parent_transaction)));
      }
      if (related) {
        if (t.is_refund) kind = "refund";
        else if (t.is_void) kind = "void";
        else if (t.is_capture && parent?.outcome === "authorized") kind = "capture";
      }
      const actionKind = t.is_refund ? "refund" : t.is_void ? "void" : t.is_capture ? "capture" : "payment";
      const waitingParent = related && Boolean(t.parent_transaction) && t.parent_transaction !== t.id &&
        actionKind !== "payment" && (!parent || (actionKind === "capture" && parent.outcome === "pending")) && observed !== "failed";
      if (queued && waitingParent) return false;

      const identity = { ...scope, providerTransactionId: t.id };
      const byTransaction = and(eq(p.provider, scope.provider), eq(p.environment, scope.environment),
        eq(p.providerNamespace, scope.providerNamespace), eq(p.providerTransactionId, t.id));
      // A held sale is still recorded below, so a child waiting for it as parent can resolve.
      const amount = BigInt(t.amount_cents);

      const factsHash = sha256(JSON.stringify(facts));
      const [latest] = await tx.select().from(e).where(and(eq(e.attemptId, attempt.id),
        eq(e.verificationMethod, "authenticated_inquiry"), eq(e.providerTransactionId, t.id)))
        .orderBy(desc(e.verifiedAt), desc(e.id)).limit(1);
      const existing = latest?.factsHash.equals(factsHash) ? latest : undefined;
      // Held or escalated evidence with these facts is processed again; anything final is not.
      if (existing && !retryable(existing)) {
        await finishSource();
        return true;
      }
      const eventId = existing ? existing.id : randomUUID();
      const [event] = existing ? [existing] : await tx.insert(e).values({
        ...scope, configurationKey: attempt.configurationKey, id: eventId, verificationMethod: "authenticated_inquiry",
        factsHash, verifiedFacts: facts, attemptId: attempt.id, providerTransactionId: t.id, providerOrderReference: t.order.id,
        observedPaymentOutcome: observed, receivedAt: now, verifiedAt: now, originEventId: queued?.id,
      }).returning();
      if (!event) return false;
      // Supersede prior incomplete authenticated evidence for this exact ID.
      if (latest?.state === "queued" && latest.id !== eventId && latest.id !== queued?.id)
        await tx.update(e).set({ state: "ignored", processedAt: now }).where(eq(e.id, latest.id));

      const exception = async (type: string) => {
        await tx.update(e).set({ state: "needs_review", lastErrorCode: type }).where(eq(e.id, eventId));
        await review(tx, type, eventId, attempt);
        if (queued?.id !== eventId) await finishSource();
        return true;
      };
      if (amount <= 0n || t.currency !== lockedOrder.currency) return exception("amount_currency_mismatch");
      if (!attempt.allowedIntegrationIds.includes(t.integration_id)) return exception("unexpected_integration");

      if (related) {
        if (t.parent_transaction === t.id) return exception("unverified_payment_action");
        if (parent && (parent.attemptId !== attempt.id || parent.integrationId !== t.integration_id ||
            parent.currency !== t.currency || (parent.transactionKind !== "payment" && parent.transactionKind !== "capture")))
          return exception("unmatched_payment_parent");
        if (!t.parent_transaction || actionKind === "payment") {
          if (observed === "failed") {
            await tx.update(e).set({ state: "ignored", processedAt: now }).where(eq(e.id, eventId));
            if (queued?.id !== eventId) await finishSource();
            return true;
          }
          return exception("unverified_payment_action");
        }
        if (waitingParent) return false;
        if (!parent || kind === "payment") {
          if (observed === "failed") {
            await tx.update(e).set({ state: "ignored", processedAt: now }).where(eq(e.id, eventId));
            if (queued?.id !== eventId) await finishSource();
            return true;
          }
          return exception("unverified_payment_action");
        }
      } else if (!t.is_standalone_payment && !t.is_auth && observed === "succeeded") {
        return exception("non_standalone_payment");
      }
      await tx.insert(p).values({ ...identity, id: randomUUID(), attemptId: attempt.id, orderId: attempt.orderId,
        integrationId: t.integration_id, amountMinor: amount, currency: t.currency, createdAt: event.verifiedAt,
        transactionKind: kind, parentTransactionId: parent?.id,
      }).onConflictDoNothing();
      const [payment] = await tx.select().from(p).where(byTransaction).for("no key update");
      if (!payment || payment.attemptId !== attempt.id || payment.currency !== t.currency ||
          payment.amountMinor !== amount || payment.integrationId !== t.integration_id || payment.transactionKind !== kind ||
          payment.parentTransactionId !== (parent?.id ?? null))
        return exception("conflicting_transaction");
      const finalizeEvent = async (state: "processed" | "ignored") => {
        await tx.update(e).set({ transactionId: payment.id, state, processedAt: now }).where(eq(e.id, eventId));
        if (queued?.id !== eventId) await finishSource();
      };
      // A confirmed reversal of the funding blocks any first credit; unresolved
      // reversal evidence additionally holds a gift, which cannot be clawed back.
      const delivery = observed === "succeeded" && !lockedOrder.settlementKind
        ? await giftHold(tx, lockedOrder.id, payment.id) : undefined;
      if (lockedOrder.orderKind === "gift" && delivery?.pending && !delivery.reversed) return false;
      const refundOfOriginal = observed === "voided" && (kind === "payment" || kind === "capture")
        && (t.is_refunded || BigInt(t.refunded_amount_cents ?? 0) > 0n);
      const captured = observed === "succeeded" || refundOfOriginal ? amount : payment.capturedMinor;
      const observedRefund = observed === "voided"
        ? t.refunded_amount_cents != null ? BigInt(t.refunded_amount_cents) : t.is_refunded ? captured : 0n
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
      if (amount !== lockedOrder.totalMinor) {
        await review(tx, "amount_currency_mismatch", eventId, attempt, payment);
        return true;
      }
      if (observed !== "succeeded") return true;
      const problem = delivery?.reversed ? "payment_reversed_before_delivery"
        : lockedOrder.settlementKind ? "second_successful_payment"
        : lockedOrder.beneficiaryAccountId && (!beneficiary || beneficiary.state === "deleted") ? "beneficiary_unavailable"
        : undefined;
      if (problem) {
        await review(tx, problem, eventId, attempt, payment);
        return true;
      }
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
