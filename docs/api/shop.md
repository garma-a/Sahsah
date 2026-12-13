# Website token shop

The website's `/tokens` page shows public prices and lets signed-in buyers buy tokens through Paymob sandbox checkout or redeem eligible zero-cost offers. Either type can be a gift. Staff manage prices and codes in AdminJS (Shop → Pricing and Promotions). The rules are in [commerce-design.md](../database/commerce-design.md). Mobile purchases use store prices (ADR 0009).

## `GET /api/v1/shop/pricing`

No account needed. `Cache-Control: public, max-age=30`; the API also keeps the result in process for 30 seconds, so a staff change shows within about a minute.

`200` `ShopPricing`:

| Field | Type | Meaning |
| --- | --- | --- |
| `currency` | `"EGP"` | |
| `pricingVersion` | string | Bumps on every staff save. `"0"` means the defaults apply and have yet to be persisted (100 EGP a token, no tiers, bundles 1/2/5). |
| `unitPriceMinor` | integer | Price of one token in piastres. |
| `minQuantity`, `maxQuantity` | `1`, `20` | The custom counter's range. |
| `bundleQuantities` | integer[] | Active preset quantities (1–20) in staff display order. |
| `bundles` | array | Active bundles in the same order. Each has a `quantity` and an optional `priceMinor` in piastres. |
| `quotes` | `ShopQuote[]` | One per quantity from 1 to 20, in order. |
| `paymentAvailable` | boolean | Whether this server can take paid checkouts (valid Paymob configuration). When `false` the shop disables payment for positive totals; zero-cost orders still work. |

`ShopQuote`: `quantity`, `subtotalMinor` (the configured bundle price or unit × quantity), `tierMinimumQuantity` (the tier that applied, omitted if none), `tierDiscountBps`, `tierReductionMinor`, `totalMinor`.

The server uses the configured price for an exact match to an active, priced bundle. That price skips the tier discount. Other quantities and legacy bundles without a price use unit and tier pricing. The applied tier is the active tier with the highest threshold at or below the quantity. The reduction is `subtotal × bps / 10000`, rounded half up to whole piastres. The public price list and checkout share exact integer arithmetic from `gameplay/shop/pricing.ts`. The price list skips malformed tier or bundle entries.

## `POST /api/v1/shop/quote`

Requires a signed-in buyer. Send `{ "quantity": 2, "promoCode": "FREELOCAL" }` with a whole quantity from 1 through 20. Presets and the custom counter use the same rules. The code is optional and is trimmed and uppercased. A code applies only to its exact configured quantity. For gifts add `"gift": { "phone": "01012345678" }`. The API normalizes valid Egyptian mobile numbers to E.164, checks the buyer has a verified phone, and blocks self-gifting.

`200 ShopCheckoutQuote` includes the `ShopQuote` fields plus `currency`, `pricingVersion`, `unitPriceMinor`, `offerSubtotalMinor` (after the quantity discount), `promoDiscountBps`, and `promoReductionMinor`. A winning gift discount instead sets `giftDiscountBps` and `giftReductionMinor`. The final `totalMinor` subtracts the larger eligible saving from the offer subtotal, preferring the gift discount on a tie. Quotes are private, uncached, and do not reserve allowance. Opening `/tokens?code=FREELOCAL` prefills the field and quotes it after sign-in. Submitting an order requires a separate click.

When configured quantity or gift pricing already makes the total zero, an active, eligible automatic free campaign must authorize it. Among overlapping campaigns, the newest eligible campaign wins. Order admission rechecks its allowance and database time window under the promotion row lock. If no automatic campaign authorizes that zero total, the ineligible free offer is omitted so the buyer can still purchase at the applicable paid price. Automatic campaigns do not change otherwise positive totals.

## `POST /api/v1/shop/orders`

Website checkout sends `expectedQuote: { pricingVersion, totalMinor }` with the price the buyer saw. A changed version or total returns `409 SHOP_PRICE_CHANGED` before an order is created. The buyer reviews a fresh quote before submitting again.

Send the same body and a UUID `Idempotency-Key` saved before sending. The server locks the buyer and rechecks the price and allowance. Positive checkout requires valid Paymob sandbox configuration. Admission freezes the order and creates one attempt, then calls Paymob after releasing database locks. A promo hold counts toward allowance until consumed or confirmed safe to release. A declined transaction does not prove its intention is closed.

`201 ShopOrderReceipt` includes `orderId`, `operationId`, `acceptedAt`, `paymentState`, and the accepted `quote`. Save the order reference and original key before redirecting the buyer to `checkoutUrl`. A matching replay returns the same order and frozen price with `Idempotency-Replayed: true`. For pending orders it returns the saved checkout URL once available. A timeout can leave a pending order without a checkout URL. Show status for that order and give authenticated inquiry time to recover it. If a fresh key matches an open unpaid Paymob purchase for the same buyer, quantity and recipient, the API refuses with `409 SHOP_ORDER_ALREADY_PENDING`, the open order's `orderId` and `reason: "same_purchase"` so the buyer can resume it. Zero-cost orders and settled, cancelled or review-held orders do not block a fresh purchase. A buyer may hold at most 3 open paid orders created in the last 24 hours (older abandoned checkouts stop counting): a fourth returns the same 409 code with the newest open order's `orderId` and `reason: "open_order_limit"`, even with `replacesPendingOrderId`. Without Paymob configuration a positive total returns `409 PAYMENT_NOT_AVAILABLE` before either check. To knowingly start another order instead, send `replacesPendingOrderId` with that exact `orderId` under a new key. The replaced order stays open and payable, and a payment on it is still verified and credited once. Any other ID returns the same 409 naming the newest open order. Zero-cost orders ignore the field.

An accepted zero-cost order has `paymentState: "not_required"`. It consumes its allowance and credits a bound beneficiary in the same transaction. Gift orders bind to the verified account matched at checkout, or to the first eligible verified claimant if unbound. A paid or free gift with an unverified recipient waits for their sign-in. The buyer sees the delivery phone without recipient account or balance details.

For local and hosted redemption, configure `SHOP_PROMO_PHONE_KEY` on the API with a stable base64-encoded 32-byte key (`openssl rand -base64 32`). Zero-cost allowance counts each held or consumed use once if either the buyer account or that promotion's keyed phone fingerprint matches. Surrounding whitespace is ignored. Keep version 1's key stable across restarts and until all campaigns using it can no longer accept redemptions. When it is unset or invalid the API logs `SHOP_PROMO_DISABLED` at boot and refuses free-code redemptions with `SHOP_PROMO_UNAVAILABLE`; nothing else stops working.

| Status | Problem code | When it applies |
| --- | --- | --- |
| 400 | `INVALID_INPUT`, `INVALID_IDENTIFIER` | Invalid request body, or missing or invalid order idempotency key |
| 400 | `SHOP_GIFT_PHONE_INVALID` | The recipient phone is not a valid Egyptian mobile number |
| 409 | `SHOP_SELF_GIFT` | The verified phone belongs to the buyer |
| 400 | `PROMO_CODE_INVALID` | The normalized code has an invalid format |
| 401 | `UNAUTHENTICATED` | A valid signed-in buyer is required |
| 403 | `SHOP_VERIFIED_PHONE_REQUIRED`, `ACCOUNT_BANNED` | The buyer needs a verified phone for a gift, a promo use, or a paid checkout, or the account is banned |
| 404 | `PROMO_CODE_NOT_FOUND` | No code matches |
| 429 | `PROMO_CODE_ATTEMPTS_LIMITED` | The account made 10 lookups of unknown codes in a minute. Requests with a code are refused until `Retry-After` seconds pass; requests without a code and successful lookups do not count |
| 409 | `PROMO_CODE_INACTIVE`, `PROMO_CODE_NOT_STARTED` | The code is switched off or its start time is in the future |
| 409 | `PROMO_CODE_WRONG_QUANTITY` | Quantity differs from the code's eligible quantity. The problem includes `eligibleQuantity` |
| 409 | `PROMO_BUYER_LIMIT_REACHED`, `PROMO_GLOBAL_LIMIT_REACHED` | The buyer or promotion has reached its allowance |
| 409 | `SHOP_ZERO_COST_UNAVAILABLE` | The quantity tier has already reduced the offer subtotal to zero |
| 409 | `SHOP_PRICE_CHANGED` | The displayed pricing version or total has changed |
| 409 | `OPERATION_CONFLICT` | An accepted buyer/key pair has a different normalized request |
| 409 | `SHOP_ORDER_ALREADY_PENDING` | `reason: "same_purchase"`: an open paid order exists for this purchase; resume the returned `orderId`. `reason: "open_order_limit"`: the buyer already holds 3 open paid orders from the last 24 hours; `orderId` is the newest. |
| 409 | `PAYMENT_NOT_AVAILABLE` | Positive checkout is disabled by missing or invalid sandbox configuration |
| 410 | `PROMO_CODE_EXPIRED` | The code has reached its end time |
| 503 | `SHOP_PROMO_UNAVAILABLE` | Preview mode or the required phone fingerprint key is unavailable. It is raised before anything is written, so the client may treat the order as not placed |


## `GET /api/v1/shop/orders/:id`

Buyer only. A missing order or an order owned by somebody else returns `404 NOT_FOUND`. The private, uncached response includes `orderId`, `isGift`, and `status`:

- `pending` means the order is awaiting verified funding.
- `declined` means the latest payment transaction failed while the order is still open. Keep polling the same order. Both `pending` and `declined` can include the original `checkoutUrl`.
- `paid` means the order settled, including locally accepted zero-cost orders. Personal orders include `tokensCredited` and current `balance`. Gifts include `giftCredited` and `giftDeliveryBlocked` (whether confirmed or unresolved reversal evidence holds delivery), and use `recipientPhone` when retained.
- `failed` means the order was confirmed closed and unpaid. The buyer can start a new order.
- `needs_review` means an open payment reconciliation case is linked to the order (or a reversed/settled payment blocked completion).

For an open order, status polling (`GET` and `HEAD` share the separate checkout request budget) attempts an authenticated Paymob lookup at most once per attempt every 15 seconds. It uses the saved provider order ID, or the merchant reference to recover an unknown attempt. A provider error or missing transaction leaves the order open. Both verified callbacks and authenticated inquiry settle through Paymob's authenticated transaction data. Signed callbacks verify canonical formats and trigger an exact authenticated transaction lookup (`GET /api/acceptance/transactions/{id}`), bypassing the polling cooldown; temporary errors keep the receipt queued and return `503` so Paymob can retry. A periodic recovery pass retries queued receipts, unknown intentions and ready checkouts older than a minute (for 24 hours, so a paid order settles even when the callback is lost and the buyer never returns), opens a review case for evidence still unresolved after two minutes, and keeps retrying that evidence for seven days, backing off with age (every pass for 10 minutes, then every 5 minutes, 30 minutes after an hour, 2 hours after a day). Each recovery list fails independently and advances past a failing candidate. An unresolved ready checkout opens no case: abandoning checkout is normal. A refund or void whose parent sale is unrecorded triggers an exact lookup of that parent. Abandoned checkouts are not closed automatically. Paymob gives no supported affirmative closed-unpaid signal for an abandoned intention, so its order stays pending and any promo hold stays counted; automatic closure is deferred. Each buyer may keep at most 3 open paid orders created in the last 24 hours. Unresolved reversal-shaped evidence, an authenticated child action of unknown kind, or a pending refund or void holds first gift delivery.

## Paymob callback and return

- `POST /api/v1/payments/paymob/callback?hmac=…` accepts Paymob's `TRANSACTION` delivery. A missing or invalid signature returns `401 PAYMOB_INVALID_SIGNATURE`. A verified delivery returns `204` after commit. The API records sanitized facts and deduplicates exact signed deliveries. Amount or currency mismatches, unmatched references, reversals, and duplicate successful payments go to the existing AdminJS Shop → Payment reviews queue. Shop → Orders displays read-only attempts, transactions and evidence.
- `GET /api/v1/payments/paymob/return/:id?hmac=…` always issues `303` to the configured website's `/tokens/checkout?order=…` for a UUID `id` (or `/tokens` otherwise). Its HMAC is advisory and only logged; the route writes nothing and has no financial side effects. The browser reads order status from the buyer-only endpoint.

See the [sandbox setup and walkthrough](../deployment/paymob-sandbox.md).
