import { createHmac, randomUUID } from "node:crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { DatabaseService } from "../../database/database.module.js";
import { accounts, paymentAttempts, paymentReconciliationCases, paymentTransactions, promotions, promoUsages, tokenOrders } from "../../database/schema/index.js";
import type { Contract } from "../contract.js";
import { accountIsBanned, GameplayIdentity } from "../platform/identity.js";
import { invariant, single } from "../platform/invariant.js";
import { scoped, log } from "../platform/logging.js";
import { GameplayProblem, requireState } from "../platform/problem.js";
import { digest, equalProof } from "../platform/proof.js";
import { GameplayRates } from "../platform/rates.js";
import { GameplayTransactions } from "../platform/transaction.js";
import type { Actor, Tx } from "../platform/types.js";
import { DEFAULT_GIFT_DISCOUNT_BPS, DEFAULT_UNIT_PRICE_MINOR, normalizeCode, PROMO_CODE_PATTERN, quote, reductionOf, type Quote } from "./pricing.js";
import { creditOrder, giftPhone, lockGiftPhone } from "./gifts.js";
import { Paymob } from "./paymob.js";
import { lockOrderAccounts, ShopPayments } from "./payments.js";
import { publicQuote, readPricing } from "./shop.js";

type CheckoutRequest = Contract<"ShopCheckoutRequest">;
type CheckoutQuote = Contract<"ShopCheckoutQuote">;
type Buyer = Pick<typeof accounts.$inferSelect, "id" | "phoneE164" | "phoneVerifiedAt">;
type Promotion = typeof promotions.$inferSelect;

function checkoutQuote(
  base: Quote,
  unit: bigint,
  version: bigint,
  discountBps: number,
  reduction: bigint,
  discountKind: "none" | "gift" | "promo_code",
): CheckoutQuote {
  return {
    ...publicQuote(base),
    currency: "EGP",
    pricingVersion: String(version),
    unitPriceMinor: Number(unit),
    offerSubtotalMinor: Number(base.totalMinor),
    promoDiscountBps: discountKind === "promo_code" ? discountBps : 0,
    promoReductionMinor: discountKind === "promo_code" ? Number(reduction) : 0,
    ...(discountKind === "gift" ? { giftDiscountBps: discountBps, giftReductionMinor: Number(reduction) } : {}),
    totalMinor: Number(base.totalMinor - reduction),
  };
}

function receipt(row: typeof tokenOrders.$inferSelect, checkoutUrl?: string): Contract<"ShopOrderReceipt"> {
  const {
    id, idempotencyKey, tokenQuantity, priceTierMinimumQuantity, usesBundlePrice, createdAt, zeroTotalAcceptedAt,
    listSubtotalMinor, quantityDiscountBps, quantityDiscountMinor, offerSubtotalMinor,
    pricingVersion, baseUnitPriceMinor, additionalDiscountBps, additionalDiscountMinor,
  } = row;
  invariant(
    row.purchaseChannel === "paymob" && row.paymentState !== "store_verified" &&
    row.additionalDiscountKind && pricingVersion !== null &&
    baseUnitPriceMinor !== null && listSubtotalMinor !== null && quantityDiscountBps !== null &&
    quantityDiscountMinor !== null && offerSubtotalMinor !== null &&
    additionalDiscountBps !== null && additionalDiscountMinor !== null,
    "SHOP_ORDER_RECEIPT_INVALID",
  );
  return {
    orderId: id,
    operationId: idempotencyKey,
    acceptedAt: new Date(zeroTotalAcceptedAt ?? createdAt).toISOString(),
    paymentState: row.paymentState,
    ...(row.paymentState === "pending" && checkoutUrl ? { checkoutUrl } : {}),
    quote: checkoutQuote({
      quantity: tokenQuantity,
      usesBundlePrice,
      subtotalMinor: listSubtotalMinor,
      tierMinimumQuantity: priceTierMinimumQuantity,
      tierDiscountBps: quantityDiscountBps,
      tierReductionMinor: quantityDiscountMinor,
      totalMinor: offerSubtotalMinor,
    }, baseUnitPriceMinor, pricingVersion, additionalDiscountBps, additionalDiscountMinor, row.additionalDiscountKind),
  };
}

/** Open, still-payable Paymob orders one buyer may hold at once. */
export const MAX_OPEN_PAID_ORDERS = 3;

/** A wrong guess at a promo code is cheap to repeat, so each account gets a few per minute. */
const PROMO_MISS_LIMIT = 10;
const PROMO_MISS_WINDOW_MS = 60_000;

/** The version 1 phone key: canonical base64 of 32 bytes, read as the environment holds it, minus stray whitespace. */
export function promoPhoneKey(env: NodeJS.ProcessEnv = process.env) {
  const encoded = (env.SHOP_PROMO_PHONE_KEY ?? "").trim();
  const key = Buffer.from(encoded, "base64");
  return key.length === 32 && key.toString("base64") === encoded ? key : undefined;
}

function buyerPhoneFingerprint(buyer: Buyer, promotion: Promotion) {
  requireState(buyer.phoneE164 && buyer.phoneVerifiedAt, "SHOP_VERIFIED_PHONE_REQUIRED", 403);
  const key = promoPhoneKey();
  requireState(promotion.phoneFingerprintKeyVersion === 1 && key, "SHOP_PROMO_UNAVAILABLE", 503);
  return createHmac("sha256", key)
    .update(`sahsah:v1:promo-phone:${promotion.id}\0`)
    .update(buyer.phoneE164)
    .digest();
}

async function allowanceProblem(db: Tx, buyer: Buyer, promotion: Promotion, fingerprint?: Buffer) {
  const p = promoUsages;
  const matchingBuyer = fingerprint
    ? sql`(${p.buyerAccountId} = ${buyer.id} OR ${p.buyerPhoneFingerprint} = ${fingerprint})`
    : eq(p.buyerAccountId, buyer.id);
  const conditions = [eq(p.promotionId, promotion.id), inArray(p.state, ["held", "consumed"])];
  if (promotion.maximumRedemptions === null) conditions.push(matchingBuyer);
  if (promotion.maximumRedemptions === null && promotion.perBuyerLimit === null) return;
  const usage = single(await db.select({
    global: sql<string>`count(*)`,
    buyer: sql<string>`count(*) FILTER (WHERE ${matchingBuyer})`,
  }).from(p).where(and(...conditions)), "SHOP_PROMO_USAGE_COUNT");

  if (promotion.perBuyerLimit !== null && Number(usage.buyer) >= promotion.perBuyerLimit) return "PROMO_BUYER_LIMIT_REACHED";
  if (promotion.maximumRedemptions !== null && Number(usage.global) >= promotion.maximumRedemptions) return "PROMO_GLOBAL_LIMIT_REACHED";
}

async function priceCheckout(db: Tx, buyer: Buyer, input: CheckoutRequest, forOrder: boolean, paymentAvailable: boolean) {
  const { unit, version, tiers, bundles, giftBps } = await readPricing(db, forOrder);
  if (forOrder && input.expectedQuote) {
    const expected = BigInt(input.expectedQuote.pricingVersion);
    // The first order persists unchanged defaults as version 1.
    const sameDefaults = expected === 0n && version === 1n && unit === BigInt(DEFAULT_UNIT_PRICE_MINOR)
      && giftBps === DEFAULT_GIFT_DISCOUNT_BPS && tiers.length === 0 && bundles.every((bundle) => bundle.price_minor === undefined);
    requireState(expected === version || sameDefaults, "SHOP_PRICE_CHANGED", 409);
  }
  let base = quote(unit, tiers, input.quantity, bundles);
  let promotion: Promotion | undefined;
  let fingerprint: Buffer | undefined;
  let discountBps = input.gift ? giftBps : 0;
  let discountKind: "gift" | "promo_code" | "none" = discountBps ? "gift" : "none";
  let reduction = reductionOf(base.totalMinor, discountBps);
  let codePromotion: Promotion | undefined;
  if (input.promoCode !== undefined) {
    requireState(PROMO_CODE_PATTERN.test(input.promoCode), "PROMO_CODE_INVALID", 400);
    const selection = db.select().from(promotions)
      .where(and(eq(promotions.code, input.promoCode), eq(promotions.trigger, "code")));
    [promotion] = forOrder ? await selection.for("no key update") : await selection;
    requireState(promotion, "PROMO_CODE_NOT_FOUND", 404);
    requireState(promotion.isActive, "PROMO_CODE_INACTIVE");
    // Read the clock after taking the promotion lock, as admission might have waited.
    const time = single((await db.execute<{ now: string }>(sql`SELECT clock_timestamp()::text AS now`)).rows, "SHOP_DATABASE_CLOCK");
    const now = Date.parse(time.now);
    const start = Date.parse(promotion.startsAt), end = Date.parse(promotion.endsAt);
    invariant(Number.isFinite(now) && Number.isFinite(start) && end > start, "SHOP_PROMO_WINDOW_INVALID");
    requireState(now >= start, "PROMO_CODE_NOT_STARTED");
    requireState(now < end, "PROMO_CODE_EXPIRED", 410);
    requireState(promotion.eligibleBundleQuantity === input.quantity, "PROMO_CODE_WRONG_QUANTITY", 409, {
      eligibleQuantity: promotion.eligibleBundleQuantity,
    });
    codePromotion = promotion;
    promotion = undefined;
  }
  const applyCode = async () => {
    if (!codePromotion) return;
    const savings = reductionOf(base.totalMinor, codePromotion.discountBps);
    if (savings <= reduction) return;
    discountKind = "promo_code";
    discountBps = codePromotion.discountBps;
    reduction = savings;
    if (forOrder && base.totalMinor > reduction) requireState(paymentAvailable, "PAYMENT_NOT_AVAILABLE");
    if (forOrder || base.totalMinor === reduction) fingerprint = buyerPhoneFingerprint(buyer, codePromotion);
    const problem = await allowanceProblem(db, buyer, codePromotion, base.totalMinor === reduction ? fingerprint : undefined);
    requireState(!problem, problem ?? "SHOP_PROMO_UNAVAILABLE");
    promotion = codePromotion;
  };
  await applyCode();
  if (base.totalMinor === reduction && !promotion) {
    const automatic = await db.select().from(promotions).where(and(
      eq(promotions.trigger, "automatic_free"), eq(promotions.isActive, true),
      eq(promotions.eligibleBundleQuantity, input.quantity),
      sql`${promotions.startsAt} <= clock_timestamp() AND ${promotions.endsAt} > clock_timestamp()`,
    )).orderBy(desc(promotions.startsAt), desc(promotions.id));
    for (const candidate of automatic) {
      const [current] = forOrder
        ? await db.select().from(promotions).where(eq(promotions.id, candidate.id)).for("no key update")
        : [candidate];
      if (!current || !current.isActive || current.trigger !== "automatic_free" || current.eligibleBundleQuantity !== input.quantity)
        continue;
      if (!buyer.phoneE164 || !buyer.phoneVerifiedAt || current.phoneFingerprintKeyVersion !== 1 || !promoPhoneKey()) continue;
      const mark = buyerPhoneFingerprint(buyer, current);
      if (await allowanceProblem(db, buyer, current, mark)) continue;
      const time = single((await db.execute<{ eligible: boolean }>(sql`
        SELECT ${current.startsAt}::timestamptz <= clock_timestamp() AND
               ${current.endsAt}::timestamptz > clock_timestamp() AS eligible
      `)).rows, "SHOP_DATABASE_CLOCK");
      if (!time.eligible) continue;
      promotion = current;
      fingerprint = mark;
      break;
    }
    if (!promotion) {
      // Omit each configured discount that would require an unavailable free campaign.
      if (base.totalMinor === 0n) {
        const subtotal = base.subtotalMinor;
        base = quote(unit, tiers.filter((tier) => reductionOf(subtotal, tier.discount_bps) < subtotal), input.quantity, bundles);
      }
      discountBps = input.gift ? giftBps : 0;
      reduction = reductionOf(base.totalMinor, discountBps);
      if (reduction === base.totalMinor) {
        reduction = 0n;
        discountBps = 0;
      }
      discountKind = discountBps ? "gift" : "none";
      await applyCode();
    }
  }
  return { base, unit, version, promotion, reduction, discountBps, discountKind, fingerprint };
}

@Injectable()
export class ShopOrders implements OnModuleInit {
  private readonly creating = new Map<string, Promise<void>>();
  private rates = new GameplayRates();

  constructor(
    private database: DatabaseService,
    private identity: GameplayIdentity,
    private transactions: GameplayTransactions,
    private paymob: Paymob,
    private payments: ShopPayments,
  ) {}

  onModuleInit() {
    // Never the value. Quotes and sign-in work without it; only free-code redemption is refused.
    if (!promoPhoneKey()) log.warn("shop.config", { code: "SHOP_PROMO_DISABLED" });
  }

  /** Prices a checkout; failed code lookups count against the account, successful ones and codeless requests do not. */
  private async price(db: Tx, buyer: Buyer, input: CheckoutRequest, forOrder: boolean) {
    const key = `promo-miss:${buyer.id}`;
    if (input.promoCode !== undefined) this.rates.refuseWindow(key, PROMO_MISS_LIMIT, PROMO_MISS_WINDOW_MS, "PROMO_CODE_ATTEMPTS_LIMITED");
    try {
      return await priceCheckout(db, buyer, input, forOrder, !!this.paymob.config);
    } catch (error) {
      if (error instanceof GameplayProblem && error.code === "PROMO_CODE_NOT_FOUND") this.rates.recordWindow(key, PROMO_MISS_WINDOW_MS);
      throw error;
    }
  }

  @scoped("shop.quote")
  async quote(actor: Actor, input: CheckoutRequest): Promise<CheckoutQuote> {
    requireState(actor.account, "UNAUTHENTICATED", 401);
    const db = this.database.db;
    const [buyer] = await db.select({
      id: accounts.id, phoneE164: accounts.phoneE164, phoneVerifiedAt: accounts.phoneVerifiedAt,
      state: accounts.state, banned: accountIsBanned,
    }).from(accounts).where(eq(accounts.id, actor.account.accountId));
    requireState(buyer?.state === "active", "UNAUTHENTICATED", 401);
    requireState(!buyer.banned, "ACCOUNT_BANNED", 403);
    const request = normalizeRequest(input);
    verifyGiftBuyer(buyer, request);
    const priced = await this.price(db, buyer, request, false);
    return checkoutQuote(priced.base, priced.unit, priced.version, priced.discountBps, priced.reduction, priced.discountKind);
  }

  @scoped("shop.order")
  async place(actor: Actor, operationId: string, request: CheckoutRequest) {
    const input = normalizeRequest(request);
    requireState(actor.account, "UNAUTHENTICATED", 401);
    const buyerId = actor.account.accountId;
    const c = this.paymob.config;
    const result = await this.transactions.transaction(async (tx) => {
      const findOrder = () => tx.select().from(tokenOrders).where(and(
        eq(tokenOrders.buyerAccountId, buyerId), eq(tokenOrders.idempotencyKey, operationId),
      ));
      let recipient;
      if (input.gift) {
        const phone = input.gift.phone;
        await lockGiftPhone(tx, phone);
        const [old] = await findOrder();
        if (!old) {
          const [owner] = await tx.select({ id: accounts.id }).from(accounts)
            .where(and(eq(accounts.phoneE164, phone), isNotNull(accounts.phoneVerifiedAt)));
          if (owner && owner.id !== buyerId) {
            const players = await lockOrderAccounts(tx, buyerId, owner.id);
            recipient = players.find((player) => player.id === owner.id && player.state === "active" && player.phoneE164 === phone && player.phoneVerifiedAt);
          }
        }
      }
      const buyer = await this.identity.activeAccount(tx, actor);
      requireState(buyer, "UNAUTHENTICATED", 401);
      const requestDigest = digest("shop.order", buyer.id, input);
      const [existing] = await findOrder();
      if (existing) {
        // An old receipt may include a note in its digest. Reconstruct that
        // digest from the original stored note without accepting new notes.
        const legacyDigest = input.gift && existing.giftNote
          ? digest("shop.order", buyer.id, { ...input, gift: { ...input.gift, note: existing.giftNote } })
          : undefined;
        requireState(equalProof(existing.requestDigest, requestDigest) ||
          (legacyDigest && equalProof(existing.requestDigest, legacyDigest)), "OPERATION_CONFLICT");
        return { row: existing, replayed: true };
      }
      verifyGiftBuyer(buyer, input);
      const { base, unit, version, promotion, reduction, discountBps, discountKind, fingerprint } = await this.price(tx, buyer, input, true);
      const total = base.totalMinor - reduction;
      if (input.expectedQuote) {
        requireState(BigInt(input.expectedQuote.totalMinor) === total, "SHOP_PRICE_CHANGED", 409);
      }
      const free = total === 0n;
      if (!free) {
        // Without Paymob no open order can be paid, so never point the buyer at one.
        requireState(c, "PAYMENT_NOT_AVAILABLE");
        requireState(buyer.phoneE164 && buyer.phoneVerifiedAt, "SHOP_VERIFIED_PHONE_REQUIRED", 403);
        // The buyer lock serializes these guards across devices. Time passing does
        // not confirm that an existing checkout has stopped accepting payment.
        const open = and(
          eq(tokenOrders.buyerAccountId, buyerId), eq(tokenOrders.purchaseChannel, "paymob"), eq(tokenOrders.paymentState, "pending"),
          sql`NOT EXISTS (SELECT 1 FROM ${paymentTransactions} p WHERE p.order_id = ${tokenOrders.id} AND p.outcome IN ('succeeded', 'voided'))`,
          sql`NOT EXISTS (SELECT 1 FROM ${paymentReconciliationCases} c WHERE c.order_id = ${tokenOrders.id})`,
        );
        const [pending] = await tx.select({ id: tokenOrders.id }).from(tokenOrders).where(and(
          open, eq(tokenOrders.tokenQuantity, input.quantity),
          input.gift
            ? and(eq(tokenOrders.orderKind, "gift"), eq(tokenOrders.recipientPhoneE164, input.gift.phone))
            : and(eq(tokenOrders.orderKind, "personal"), isNull(tokenOrders.recipientPhoneE164)),
        )).orderBy(desc(tokenOrders.createdAt), desc(tokenOrders.id)).limit(1);
        // The buyer may knowingly leave the newest open order payable and start
        // another. Any other ID gets the same 409, naming the real blocker.
        requireState(!pending || pending.id === input.replacesPendingOrderId,
          "SHOP_ORDER_ALREADY_PENDING", 409, pending ? { orderId: pending.id, reason: "same_purchase" } : {});
        // Abandoned checkouts are never closed automatically, so bound how many
        // payable orders (and promo holds) one buyer can open. Like recovery,
        // count only the last 24 hours, so old abandoned checkouts stop counting.
        const openOrders = await tx.select({ id: tokenOrders.id }).from(tokenOrders).where(and(open,
          sql`${tokenOrders.createdAt} >= statement_timestamp() - interval '24 hours'`))
          .orderBy(desc(tokenOrders.createdAt), desc(tokenOrders.id)).limit(MAX_OPEN_PAID_ORDERS);
        requireState(openOrders.length < MAX_OPEN_PAID_ORDERS, "SHOP_ORDER_ALREADY_PENDING", 409,
          openOrders[0] ? { orderId: openOrders[0].id, reason: "open_order_limit" } : {});
      }

      const orderId = randomUUID();
      const now = sql`statement_timestamp()`;
      const row = single(await tx.insert(tokenOrders).values({
        id: orderId,
        buyerAccountId: buyer.id,
        beneficiaryAccountId: input.gift ? recipient?.id : buyer.id,
        orderKind: input.gift ? "gift" : "personal",
        recipientPhoneE164: input.gift?.phone,
        recipientBoundAt: recipient ? now : undefined,
        createdAt: now,
        purchaseChannel: "paymob",
        tokenQuantity: base.quantity,
        currency: "EGP",
        pricingVersion: version,
        usesBundlePrice: base.usesBundlePrice,
        baseUnitPriceMinor: unit,
        priceTierMinimumQuantity: base.tierMinimumQuantity,
        listSubtotalMinor: base.subtotalMinor,
        quantityDiscountBps: base.tierDiscountBps,
        quantityDiscountMinor: base.tierReductionMinor,
        offerSubtotalMinor: base.totalMinor,
        additionalDiscountKind: discountKind,
        additionalDiscountBps: discountBps,
        additionalDiscountMinor: reduction,
        appliedPromotionId: promotion?.id,
        appliedPromotionTrigger: promotion?.trigger,
        totalMinor: total,
        paymentState: free ? "not_required" : "pending",
        settlementKind: free ? "zero_cost" : null,
        zeroTotalAcceptedAt: free ? now : null,
        settledAt: free ? now : null,
        idempotencyKey: operationId,
        requestDigest,
      }).returning(), "SHOP_ORDER_WRITE");
      if (promotion) {
        await tx.insert(promoUsages).values({
          orderId, promotionId: promotion.id, buyerAccountId: buyer.id,
          state: free ? "consumed" : "held", heldAt: now, consumedAt: free ? now : null,
          buyerPhoneFingerprint: fingerprint, phoneFingerprintKeyVersion: promotion.phoneFingerprintKeyVersion,
        });
      }
      await creditOrder(tx, row);
      this.transactions.afterCommit(tx, () => log.info("shop.order", { count: base.quantity }));
      if (free) return { row, replayed: false };

      invariant(c && buyer.phoneE164, "SHOP_PAYMOB_CONFIGURATION_MISSING");
      const attemptId = randomUUID();
      const attempt = single(await tx.insert(paymentAttempts).values({
        id: attemptId, orderId, requestKey: operationId, specialReference: attemptId,
        environment: "test", providerNamespace: c.namespace, configurationKey: c.configurationKey,
        allowedIntegrationIds: c.integrations.map(String), createdAt: now,
      }).returning(), "SHOP_PAYMENT_ATTEMPT_WRITE");
      return { row, replayed: false, checkout: { attempt, amount: Number(total), phone: buyer.phoneE164, name: buyer.displayName ?? "" } };
    });
    const { row, replayed, checkout } = result;
    if (checkout) {
      const creating = this.payments.createCheckout(checkout.attempt, { id: row.id, amount: checkout.amount }, checkout);
      if (this.creating.size < 128) this.creating.set(row.id, creating);
      try {
        await creating;
      } finally {
        this.creating.delete(row.id);
      }
    } else {
      await this.creating.get(row.id);
    }
    if (row.paymentState !== "pending") return { receipt: receipt(row), replayed };
    const db = this.database.db;
    const [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, row.id))
      .orderBy(desc(paymentAttempts.createdAt), desc(paymentAttempts.id)).limit(1);
    const [current] = await db.select().from(tokenOrders).where(eq(tokenOrders.id, row.id));
    return { receipt: receipt(current ?? row, attempt && this.paymob.checkoutUrl(attempt)), replayed };
  }
}

function normalizeRequest(input: CheckoutRequest): CheckoutRequest {
  return {
    quantity: input.quantity,
    ...(input.promoCode === undefined ? {} : { promoCode: normalizeCode(input.promoCode) }),
    ...(input.gift ? { gift: { phone: giftPhone(input.gift.phone) } } : {}),
    ...(input.expectedQuote === undefined ? {} : {
      expectedQuote: { pricingVersion: input.expectedQuote.pricingVersion, totalMinor: input.expectedQuote.totalMinor },
    }),
    // Present only when sent, so earlier receipts keep their original digest.
    ...(input.replacesPendingOrderId === undefined ? {} : { replacesPendingOrderId: input.replacesPendingOrderId.toLowerCase() }),
  };
}

function verifyGiftBuyer(buyer: Buyer, input: CheckoutRequest) {
  if (!input.gift) return;
  requireState(buyer.phoneE164 && buyer.phoneVerifiedAt, "SHOP_VERIFIED_PHONE_REQUIRED", 403);
  requireState(buyer.phoneE164 !== input.gift.phone, "SHOP_SELF_GIFT", 409);
}
