import type { QuantityTier, ShopBundle } from "../../database/schema/types.js";

/** Website purchase rules shared by the public shop and AdminJS (docs/database/commerce-design.md). */
export const MIN_TOKEN_QUANTITY = 1;
export const MAX_TOKEN_QUANTITY = 20;
export const MAX_BUNDLES = 8;
export const MAX_PRICE_MINOR = 10_000_000; // 100,000 EGP
export const PROMO_CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/;
export const normalizeCode = (value: unknown) => (typeof value === "string" ? value.trim().toUpperCase() : "");
/** Used until staff first save pricing: the accepted 100 EGP base and the historical 10% gift discount. */
export const DEFAULT_UNIT_PRICE_MINOR = 10_000;
export const DEFAULT_GIFT_DISCOUNT_BPS = 1_000;
export const DEFAULT_BUNDLES: ShopBundle[] = [
  { quantity: 1, is_active: true, display_order: 0 },
  { quantity: 2, is_active: true, display_order: 1 },
  { quantity: 5, is_active: true, display_order: 2 },
];

export type Quote = {
  quantity: number;
  usesBundlePrice: boolean;
  subtotalMinor: bigint;
  tierMinimumQuantity: number | null;
  tierDiscountBps: number;
  tierReductionMinor: bigint;
  totalMinor: bigint;
};

/** The active tier with the highest threshold not above the quantity, if any. */
export function tierFor(tiers: readonly QuantityTier[], quantity: number): QuantityTier | undefined {
  let best: QuantityTier | undefined;
  for (const tier of tiers)
    if (tier.is_active && tier.minimum_quantity <= quantity && (!best || tier.minimum_quantity > best.minimum_quantity)) best = tier;
  return best;
}

/** A percentage of an amount in whole minor units, rounded half up; exact integers, never floats. */
export function reductionOf(amountMinor: bigint, bps: number): bigint {
  return (amountMinor * BigInt(bps) + 5_000n) / 10_000n;
}

/** A priced active bundle takes precedence over the quantity tier. */
export function quote(unitPriceMinor: bigint, tiers: readonly QuantityTier[], quantity: number, bundles: readonly ShopBundle[] = []): Quote {
  if (!Number.isSafeInteger(quantity) || quantity < MIN_TOKEN_QUANTITY || quantity > MAX_TOKEN_QUANTITY) throw new RangeError("quantity out of range");
  const price = bundles.find((bundle) => bundle.quantity === quantity && bundle.is_active)?.price_minor;
  const subtotalMinor = price === undefined ? unitPriceMinor * BigInt(quantity) : BigInt(price);
  const tier = price === undefined ? tierFor(tiers, quantity) : undefined;
  const tierReductionMinor = tier ? reductionOf(subtotalMinor, tier.discount_bps) : 0n;
  return {
    quantity,
    usesBundlePrice: price !== undefined,
    subtotalMinor,
    tierMinimumQuantity: tier?.minimum_quantity ?? null,
    tierDiscountBps: tier?.discount_bps ?? 0,
    tierReductionMinor,
    totalMinor: subtotalMinor - tierReductionMinor,
  };
}
