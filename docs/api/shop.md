# Website token shop

The website's `/tokens` page shows public prices and lets signed-in buyers redeem eligible promo codes on personal zero-cost orders. Staff manage prices and codes in AdminJS (Shop → Pricing and Promotions). The rules are in [commerce-design.md](../database/commerce-design.md). Mobile purchases use store prices (ADR 0009).

## `GET /api/v1/shop/pricing`

No account needed. `Cache-Control: public, max-age=30`; the API also keeps the result in process for 30 seconds, so a staff change shows within about a minute.

`200` `ShopPricing`:

| Field | Type | Meaning |
| --- | --- | --- |
| `currency` | `"EGP"` | |
| `pricingVersion` | string | Bumps on every staff save. `"0"` means the defaults apply and have yet to be persisted (100 EGP a token, no tiers, bundles 1/2/5). |
| `unitPriceMinor` | integer | Price of one token in piastres. |
| `minQuantity`, `maxQuantity` | `1`, `20` | The custom counter's range. |
| `bundleQuantities` | `(1\|2\|5)[]` | Active preset bundles in staff display order. |
| `quotes` | `ShopQuote[]` | One per quantity from 1 to 20, in order. |

`ShopQuote`: `quantity`, `subtotalMinor` (unit × quantity), `tierMinimumQuantity` (the tier that applied, omitted if none), `tierDiscountBps`, `tierReductionMinor`, `totalMinor`.

The server computes every price. The applied tier is the active tier with the highest threshold at or below the quantity. The reduction is `subtotal × bps / 10000`, rounded half up to whole piastres. The public price list and checkout share exact integer arithmetic from `gameplay/shop/pricing.ts`. The price list skips malformed tier or bundle entries.

## `POST /api/v1/shop/quote`

Requires a signed-in buyer. Send `{ "quantity": 2, "promoCode": "FREELOCAL" }` with a whole quantity from 1 through 20. Presets and the custom counter use the same rules. The code is optional and is trimmed and uppercased. A code applies only to its exact configured quantity.

`200 ShopCheckoutQuote` includes the `ShopQuote` fields plus `currency`, `pricingVersion`, `unitPriceMinor`, `offerSubtotalMinor` (after the quantity discount), `promoDiscountBps`, and `promoReductionMinor`. The final `totalMinor` subtracts the promo reduction from the offer subtotal. Quotes are private, uncached, and do not reserve allowance. Opening `/tokens?code=FREELOCAL` prefills the field and quotes it after sign-in. Submitting an order requires a separate click.

Automatic free campaigns are outside this release and are ignored when computing quotes. A quantity tier that brings the price to zero on its own cannot be redeemed here.

## `POST /api/v1/shop/orders`

Send the same body and a UUID `Idempotency-Key` saved before sending. The server locks the buyer and rechecks the price and allowance. A positive total returns `PAYMENT_NOT_AVAILABLE`. An accepted zero-cost order commits its snapshot, consumed promo usage and directly sourced token credit in one transaction. The quote can show version `"0"` on a fresh database. The first accepted order using those defaults saves them as pricing version `"1"`.

`201 ShopOrderReceipt` includes `orderId`, `operationId`, `acceptedAt`, `paymentState: "not_required"`, and the accepted `quote`. A matching replay returns the same receipt with `Idempotency-Replayed: true`. The website reads the current balance separately through `GET /api/v1/me`. Accepted orders are visible in AdminJS (Shop → Orders).

For local and hosted redemption, configure `SHOP_PROMO_PHONE_KEY` on the API with a stable base64-encoded 32-byte key (`openssl rand -base64 32`). Zero-cost allowance counts each held or consumed use once if either the buyer account or that promotion's keyed phone fingerprint matches. Surrounding whitespace is ignored. Keep version 1's key stable across restarts and until all campaigns using it can no longer accept redemptions. When it is unset or invalid the API logs `SHOP_PROMO_DISABLED` at boot and refuses free-code redemptions with `SHOP_PROMO_UNAVAILABLE`; nothing else stops working.

| Status | Problem code | When it applies |
| --- | --- | --- |
| 400 | `INVALID_INPUT`, `INVALID_IDENTIFIER` | Invalid request body, or missing or invalid order idempotency key |
| 400 | `PROMO_CODE_INVALID` | The normalized code has an invalid format |
| 401 | `UNAUTHENTICATED` | A valid signed-in buyer is required |
| 403 | `SHOP_VERIFIED_PHONE_REQUIRED`, `ACCOUNT_BANNED` | The buyer needs a verified phone for a zero-cost redemption, or the account is banned |
| 404 | `PROMO_CODE_NOT_FOUND` | No code matches |
| 429 | `PROMO_CODE_ATTEMPTS_LIMITED` | The account made 10 lookups of unknown codes in a minute. Requests with a code are refused until `Retry-After` seconds pass; requests without a code and successful lookups do not count |
| 409 | `PROMO_CODE_INACTIVE`, `PROMO_CODE_NOT_STARTED` | The code is switched off or its start time is in the future |
| 409 | `PROMO_CODE_WRONG_QUANTITY` | Quantity differs from the code's exact bundle. The problem includes `eligibleQuantity` |
| 409 | `PROMO_BUYER_LIMIT_REACHED`, `PROMO_GLOBAL_LIMIT_REACHED` | The buyer or promotion has reached its allowance |
| 409 | `SHOP_ZERO_COST_UNAVAILABLE` | The quantity tier has already reduced the offer subtotal to zero |
| 409 | `OPERATION_CONFLICT` | An accepted buyer/key pair has a different normalized request |
| 409 | `PAYMENT_NOT_AVAILABLE` | The order's recalculated total is positive |
| 410 | `PROMO_CODE_EXPIRED` | The code has reached its end time |
| 503 | `SHOP_PROMO_UNAVAILABLE` | Preview mode or the required phone fingerprint key is unavailable. It is raised before anything is written, so the client may treat the order as not placed |
