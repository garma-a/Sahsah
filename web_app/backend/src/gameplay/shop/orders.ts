import { createHmac, randomUUID } from "node:crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { and, eq, inArray, sql } from "drizzle-orm";
import { DatabaseService } from "../../database/database.module.js";
import { accounts, promotions, promoUsages, tokenLedgerEntries, tokenOrders } from "../../database/schema/index.js";
import type { Contract } from "../contract.js";
import { accountIsBanned, GameplayIdentity } from "../platform/identity.js";
import { invariant, single } from "../platform/invariant.js";
import { scoped, log } from "../platform/logging.js";
import { GameplayProblem, requireState } from "../platform/problem.js";
import { digest, equalProof } from "../platform/proof.js";
import { GameplayRates } from "../platform/rates.js";
import { GameplayTransactions } from "../platform/transaction.js";
import type { Actor, Tx } from "../platform/types.js";
import { normalizeCode, PROMO_CODE_PATTERN, quote, reductionOf, type Quote } from "./pricing.js";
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
): CheckoutQuote {
  return {
    ...publicQuote(base),
    currency: "EGP",
    pricingVersion: String(version),
    unitPriceMinor: Number(unit),
    offerSubtotalMinor: Number(base.totalMinor),
    promoDiscountBps: discountBps,
    promoReductionMinor: Number(reduction),
    totalMinor: Number(base.totalMinor - reduction),
  };
}

function receipt(row: typeof tokenOrders.$inferSelect): Contract<"ShopOrderReceipt"> {
  const {
    id, idempotencyKey, tokenQuantity, priceTierMinimumQuantity, zeroTotalAcceptedAt,
    listSubtotalMinor, quantityDiscountBps, quantityDiscountMinor, offerSubtotalMinor,
    pricingVersion, baseUnitPriceMinor, additionalDiscountBps, additionalDiscountMinor,
  } = row;
  invariant(
    row.paymentState === "not_required" && row.settlementKind === "zero_cost" &&
    row.totalMinor === 0n && zeroTotalAcceptedAt && pricingVersion !== null &&
    baseUnitPriceMinor !== null && listSubtotalMinor !== null && quantityDiscountBps !== null &&
    quantityDiscountMinor !== null && offerSubtotalMinor !== null &&
    additionalDiscountBps !== null && additionalDiscountMinor !== null,
    "SHOP_ORDER_RECEIPT_INVALID",
  );
  return {
    orderId: id,
    operationId: idempotencyKey,
    acceptedAt: new Date(zeroTotalAcceptedAt).toISOString(),
    paymentState: "not_required",
    quote: checkoutQuote({
      quantity: tokenQuantity,
      subtotalMinor: listSubtotalMinor,
      tierMinimumQuantity: priceTierMinimumQuantity,
      tierDiscountBps: quantityDiscountBps,
      tierReductionMinor: quantityDiscountMinor,
      totalMinor: offerSubtotalMinor,
    }, baseUnitPriceMinor, pricingVersion, additionalDiscountBps, additionalDiscountMinor),
  };
}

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

async function checkAllowance(db: Tx, buyer: Buyer, promotion: Promotion, fingerprint?: Buffer) {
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

  requireState(promotion.perBuyerLimit === null || Number(usage.buyer) < promotion.perBuyerLimit, "PROMO_BUYER_LIMIT_REACHED");
  requireState(promotion.maximumRedemptions === null || Number(usage.global) < promotion.maximumRedemptions, "PROMO_GLOBAL_LIMIT_REACHED");
}

async function priceCheckout(db: Tx, buyer: Buyer, input: CheckoutRequest, forOrder: boolean) {
  const { unit, version, tiers } = await readPricing(db, forOrder);
  const base = quote(unit, tiers, input.quantity);
  let promotion: Promotion | undefined;
  let fingerprint: Buffer | undefined;
  let reduction = 0n;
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
    reduction = reductionOf(base.totalMinor, promotion.discountBps);
    if (base.totalMinor > 0n && base.totalMinor === reduction) fingerprint = buyerPhoneFingerprint(buyer, promotion);
    await checkAllowance(db, buyer, promotion, fingerprint);
  }
  requireState(base.totalMinor > 0n, "SHOP_ZERO_COST_UNAVAILABLE");
  return { base, unit, version, promotion, reduction, fingerprint };
}

@Injectable()
export class ShopOrders implements OnModuleInit {
  private rates = new GameplayRates();
  constructor(
    private database: DatabaseService,
    private identity: GameplayIdentity,
    private transactions: GameplayTransactions,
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
      return await priceCheckout(db, buyer, input, forOrder);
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
    const priced = await this.price(db, buyer, normalizeRequest(input), false);
    return checkoutQuote(priced.base, priced.unit, priced.version, priced.promotion?.discountBps ?? 0, priced.reduction);
  }

  @scoped("shop.order")
  async place(actor: Actor, operationId: string, request: CheckoutRequest) {
    const input = normalizeRequest(request);
    return this.transactions.transaction(async (tx) => {
      // The buyer lock serializes retries and protects the phone used for eligibility.
      const buyer = await this.identity.activeAccount(tx, actor);
      requireState(buyer, "UNAUTHENTICATED", 401);
      const requestDigest = digest("shop.order", buyer.id, input);
      const [existing] = await tx.select().from(tokenOrders).where(and(
        eq(tokenOrders.buyerAccountId, buyer.id), eq(tokenOrders.idempotencyKey, operationId),
      ));
      if (existing) {
        requireState(equalProof(existing.requestDigest, requestDigest), "OPERATION_CONFLICT");
        return { receipt: receipt(existing), replayed: true };
      }

      const { base, unit, version, promotion, reduction, fingerprint } = await this.price(tx, buyer, input, true);
      const total = base.totalMinor - reduction;
      requireState(total === 0n, "PAYMENT_NOT_AVAILABLE");
      invariant(promotion && fingerprint, "SHOP_ZERO_COST_PROMO_MISSING");

      const orderId = randomUUID();
      const now = sql`statement_timestamp()`;
      const row = single(await tx.insert(tokenOrders).values({
        id: orderId,
        buyerAccountId: buyer.id,
        beneficiaryAccountId: buyer.id,
        orderKind: "personal",
        purchaseChannel: "paymob",
        tokenQuantity: base.quantity,
        currency: "EGP",
        pricingVersion: version,
        baseUnitPriceMinor: unit,
        priceTierMinimumQuantity: base.tierMinimumQuantity,
        listSubtotalMinor: base.subtotalMinor,
        quantityDiscountBps: base.tierDiscountBps,
        quantityDiscountMinor: base.tierReductionMinor,
        offerSubtotalMinor: base.totalMinor,
        additionalDiscountKind: "promo_code",
        additionalDiscountBps: promotion.discountBps,
        additionalDiscountMinor: reduction,
        appliedPromotionId: promotion.id,
        appliedPromotionTrigger: "code",
        totalMinor: total,
        paymentState: "not_required",
        settlementKind: "zero_cost",
        zeroTotalAcceptedAt: now,
        settledAt: now,
        idempotencyKey: operationId,
        requestDigest,
      }).returning(), "SHOP_ORDER_WRITE");
      await tx.insert(promoUsages).values({
        orderId,
        promotionId: promotion.id,
        buyerAccountId: buyer.id,
        state: "consumed",
        consumedAt: now,
        buyerPhoneFingerprint: fingerprint,
        phoneFingerprintKeyVersion: promotion.phoneFingerprintKeyVersion,
      });
      await tx.insert(tokenLedgerEntries).values({
        id: randomUUID(),
        accountId: buyer.id,
        entryKind: "credit",
        amount: base.quantity,
        idempotencyKey: `order:${orderId}`,
        sourceOrderId: orderId,
        sourceOrderSettlementKind: "zero_cost",
      });
      this.transactions.afterCommit(tx, () => log.info("shop.order", { count: base.quantity }));
      return { receipt: receipt(row), replayed: false };
    });
  }
}

function normalizeRequest(input: CheckoutRequest): CheckoutRequest {
  return input.promoCode === undefined ? input : { ...input, promoCode: normalizeCode(input.promoCode) };
}
