import { Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { DatabaseService } from "../../database/database.module.js";
import * as s from "../../database/schema/index.js";
import type { QuantityTier, ShopBundle } from "../../database/schema/types.js";
import type { Contract } from "../contract.js";
import { invariant } from "../platform/invariant.js";
import { scoped } from "../platform/logging.js";
import type { Tx } from "../platform/types.js";
import { Paymob } from "./paymob.js";
import { DEFAULT_BUNDLES, DEFAULT_GIFT_DISCOUNT_BPS, DEFAULT_UNIT_PRICE_MINOR, MAX_BUNDLES, MAX_PRICE_MINOR, MAX_TOKEN_QUANTITY, MIN_TOKEN_QUANTITY, quote, type Quote } from "./pricing.js";

const PRICING_TTL_MS = 30_000;
const whole = (value: unknown, min: number, max: number) => (typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max ? value : undefined);

/** Staff-written JSON read back as data: a malformed tier or bundle is dropped, never trusted. */
function tiersOf(value: unknown): QuantityTier[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const minimum = whole(t.minimum_quantity, MIN_TOKEN_QUANTITY, MAX_TOKEN_QUANTITY), bps = whole(t.discount_bps, 0, 10_000);
    return minimum !== undefined && bps !== undefined && typeof t.is_active === "boolean" ? [{ minimum_quantity: minimum, discount_bps: bps, is_active: t.is_active }] : [];
  });
}
function bundlesOf(value: unknown): ShopBundle[] {
  if (!Array.isArray(value)) return [];
  const quantities = new Set<number>();
  return value.flatMap((raw) => {
    const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const quantity = whole(b.quantity, MIN_TOKEN_QUANTITY, MAX_TOKEN_QUANTITY);
    const order = whole(b.display_order, 0, MAX_BUNDLES - 1);
    const price = whole(b.price_minor, 1, MAX_PRICE_MINOR);
    if (quantity === undefined || quantities.has(quantity) || order === undefined || typeof b.is_active !== "boolean"
        || (b.price_minor !== undefined && price === undefined)) return [];
    quantities.add(quantity);
    return [{ quantity, is_active: b.is_active, display_order: order, ...(price === undefined ? {} : { price_minor: price }) }];
  });
}

export async function readPricing(db: Tx, forOrder = false) {
  const t = s.shopSettings;
  const selection = () => db
    .select({ version: t.pricingVersion, unit: t.baseUnitPriceMinor, giftBps: t.giftDiscountBps, tiers: t.quantityTiers, bundles: t.bundles })
    .from(t)
    .where(eq(t.id, 1));
  let [row] = forOrder ? await selection().for("share") : await selection();
  if (forOrder && !row) {
    // The default quote has no persisted version yet. Only a committed order saves it.
    await db.insert(t).values({
      id: 1,
      baseUnitPriceMinor: BigInt(DEFAULT_UNIT_PRICE_MINOR),
      giftDiscountBps: DEFAULT_GIFT_DISCOUNT_BPS,
      bundles: DEFAULT_BUNDLES,
    }).onConflictDoNothing({ target: t.id });
    [row] = await selection().for("share");
    invariant(row, "SHOP_PRICING_MISSING");
  }
  const unit = row?.unit ?? BigInt(DEFAULT_UNIT_PRICE_MINOR);
  invariant(unit > 0n && unit * BigInt(MAX_TOKEN_QUANTITY) <= BigInt(Number.MAX_SAFE_INTEGER), "SHOP_PRICE_OUT_OF_RANGE");
  return {
    unit,
    giftBps: row?.giftBps ?? DEFAULT_GIFT_DISCOUNT_BPS,
    version: row?.version ?? 0n,
    tiers: row ? tiersOf(row.tiers) : [],
    bundles: row ? bundlesOf(row.bundles) : DEFAULT_BUNDLES,
  };
}

export function publicQuote(q: Quote): Contract<"ShopQuote"> {
  return {
    quantity: q.quantity,
    subtotalMinor: Number(q.subtotalMinor),
    ...(q.tierMinimumQuantity === null ? {} : { tierMinimumQuantity: q.tierMinimumQuantity }),
    tierDiscountBps: q.tierDiscountBps,
    tierReductionMinor: Number(q.tierReductionMinor),
    totalMinor: Number(q.totalMinor),
  };
}

/** Website token prices as staff set them in AdminJS; one row, kept in process briefly. */
@Injectable()
export class ShopService {
  private cache?: { until: number; value: Contract<"ShopPricing"> };
  constructor(readonly database: DatabaseService, private readonly paymob: Paymob) {}

  @scoped("shop.pricing")
  async pricing(): Promise<Contract<"ShopPricing">> {
    if (this.cache && this.cache.until > Date.now()) return this.cache.value;
    const { unit, version, tiers, bundles } = await readPricing(this.database.db);
    const quotes = Array.from({ length: MAX_TOKEN_QUANTITY - MIN_TOKEN_QUANTITY + 1 }, (_, i) =>
      publicQuote(quote(unit, tiers, MIN_TOKEN_QUANTITY + i, bundles)));
    const activeBundles = bundles.filter((b) => b.is_active).sort((a, b) => a.display_order - b.display_order);
    const value: Contract<"ShopPricing"> = {
      currency: "EGP",
      pricingVersion: String(version),
      unitPriceMinor: Number(unit),
      minQuantity: MIN_TOKEN_QUANTITY,
      maxQuantity: MAX_TOKEN_QUANTITY,
      bundleQuantities: activeBundles.map((b) => b.quantity),
      bundles: activeBundles.map((b) => ({
        quantity: b.quantity, ...(b.price_minor === undefined ? {} : { priceMinor: b.price_minor }),
      })),
      quotes,
      paymentAvailable: !!this.paymob.config,
    };
    this.cache = { until: Date.now() + PRICING_TTL_MS, value };
    return value;
  }
}
