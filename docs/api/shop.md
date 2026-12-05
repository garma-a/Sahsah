# Website token prices

Public, read-only price list for the website's `/tokens` page. Staff set the prices in AdminJS (Shop → pricing). The rules are in [commerce-design.md](../database/commerce-design.md). Orders, promo codes, Paymob checkout and gifts come in later PRs. Mobile store purchases use store prices (ADR 0009) and do not read this endpoint.

## `GET /api/v1/shop/pricing`

No account needed. `Cache-Control: public, max-age=30`; the API also keeps the result in process for 30 seconds, so a staff change shows within about a minute.

`200` `ShopPricing`:

| Field | Type | Meaning |
| --- | --- | --- |
| `currency` | `"EGP"` | |
| `pricingVersion` | string | Bumps on every staff save; `"0"` means staff never saved and the defaults apply (100 EGP a token, no tiers, bundles 1/2/5). |
| `unitPriceMinor` | integer | Price of one token in piastres. |
| `minQuantity`, `maxQuantity` | `1`, `20` | The custom counter's range. |
| `bundleQuantities` | `(1\|2\|5)[]` | Active preset bundles in staff display order. |
| `quotes` | `ShopQuote[]` | One per quantity from 1 to 20, in order. |

`ShopQuote`: `quantity`, `subtotalMinor` (unit × quantity), `tierMinimumQuantity` (the tier that applied, omitted if none), `tierDiscountBps`, `tierReductionMinor`, `totalMinor`.

The server computes every price; clients only display it. The applied tier is the active tier with the highest threshold at or below the quantity. The reduction is `subtotal × bps / 10000`, rounded half up to whole piastres, with exact integer arithmetic (`gameplay/shop/pricing.ts`, shared with AdminJS and the later checkout). A malformed tier or bundle in the stored settings is dropped, not trusted.
