# Paymob website checkout

Configure these variables on the website API. Incomplete or invalid configuration disables paid checkout at boot.

## Sandbox setup

Use the Paymob dashboard's **Test** mode for credentials and integration IDs. Test mode rejects known live key prefixes.

| Variable | Value |
| --- | --- |
| `PAYMOB_MODE` | `test` by default when unset or empty. Only `live` opts into live checkout. |
| `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY` | Egyptian test key pair, prefixed `egy_sk_test_` and `egy_pk_test_` (or the regionless `sk_test_` and `pk_test_` forms). |
| `PAYMOB_HMAC_SECRET` | The dashboard HMAC secret for signing callbacks. |
| `PAYMOB_CARD_INTEGRATION_ID` | Test online card integration ID. |
| `PAYMOB_WALLET_INTEGRATION_ID` | Test mobile wallet integration ID. Leave empty for card only. |
| `PAYMOB_API_KEY` | Required. Dashboard API Key used to obtain an inquiry auth token: every settlement uses authenticated transaction data, so without it paid checkout stays unavailable. |
| `PAYMOB_API_BASE` | Optional API origin. Defaults to `https://accept.paymob.com`. Checkout opens on `https://eg.checkout.paymob.com/`. |
| `PAYMOB_CALLBACK_BASE` | API origin. Use `http://localhost:3001` for local inquiry only, or a browser- and Paymob-reachable HTTPS API origin for callbacks. |
| `PAYMOB_RETURN_BASE` | Website origin, e.g. `http://localhost:3000`. |
| `SHOP_PROMO_PHONE_KEY` | Existing stable base64-encoded 32-byte key. Required when a promo wins, including zero-cost gift tests. |

Use origins without path or query. With an HTTPS callback base the API sends `/api/v1/payments/paymob/callback` as the Intention's notification URL. With a loopback HTTP base it omits that field and uses authenticated inquiry for recovery. The browser returns via `<PAYMOB_CALLBACK_BASE>/api/v1/payments/paymob/return/<orderId>` and is redirected to `<PAYMOB_RETURN_BASE>/tokens/checkout?order=<orderId>`. Keep the sandbox key pair and HMAC secret stable while testing open orders. Known limitation: Abandoned checkouts are not closed automatically. Paymob gives no supported affirmative closed-unpaid signal for an abandoned intention, so its order stays pending and any promo hold stays counted; automatic closure is deferred. Each buyer may keep at most 3 open paid orders created in the last 24 hours. Every 30 seconds the API also inquires about one aged ready checkout, so a paid order whose callback was lost still settles. The secret key also encrypts the saved checkout credential.

## Live mode

Do not switch keys while live orders are open. Changing the public key changes the checkout namespace, and changing the secret key changes the encryption key for saved checkout credentials.

1. Set `PAYMOB_MODE=live` on the website API. From the client's live Paymob dashboard, copy the live `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_API_KEY`, `PAYMOB_HMAC_SECRET` and `PAYMOB_CARD_INTEGRATION_ID`. Set `PAYMOB_WALLET_INTEGRATION_ID` to the live wallet ID if enabled, otherwise leave it empty.
2. Set `PAYMOB_CALLBACK_BASE=https://api.sa7sa7.cc` and `PAYMOB_RETURN_BASE=https://sa7sa7.cc`. Both must use HTTPS. Leave `PAYMOB_API_BASE` unset.
3. Restart the API and check that the `shop.paymob.config` boot log shows `"mode":"live"` with no reason code.
4. Make a small real purchase, confirm the order settles, then refund it in the Paymob dashboard.

## Local walkthrough

1. Start PostgreSQL with `docker start backend-postgres-1`. In `web_app/backend/.env`, use the local runtime and migration URLs from `.env.example` on port `5433`. Set `PORT=3001`, `CORS_ORIGINS=http://localhost:3000`, and `GAMEPLAY_ENABLED=true`. Configure the local Firebase and WhatsApp phone sign-in variables, with the preview variables empty. Put the sandbox values from the table in this file. [Phone sign-in configuration](../api/sign-in.md#configuration)
2. From `web_app/backend` run `npx -y pnpm@10.34.3 db:migrate`, `npx -y pnpm@10.34.3 db:grant-runtime`, and `node --env-file=.env dist/main.js`. From `web_app/frontend` set `NEXT_PUBLIC_API_URL=http://localhost:3001/api` and the matching Firebase browser values in `.env.local`, then run `npx -y pnpm@10.34.3 dev`. Confirm `http://localhost:3001/api/health/ready` before buying.
3. Sign in at `http://localhost:3000/sign-in` using a test player phone. Open `http://localhost:3000/tokens`, select a quantity with a positive price, and click **ادفع**. Hosted checkout should show card and, if configured, wallet. For card use Mastercard `5123456789012346`, name `Test Account`, expiry `01/39`, CVV `123`. For wallet use `01010101010`, MPIN `123456`, OTP `123456`. Use a fresh order for the second method. [Paymob test credentials](https://developers.paymob.com/paymob-docs/need-help/setup-guides/test-credentials)
4. After success, the return page may briefly show **بنتأكد من طلبك** while inquiry runs. **الطلب تم** shows the purchased tokens and current balance for a personal order. Reloading leaves the balance unchanged. To test pending, leave a new checkout incomplete and open `http://localhost:3000/tokens/checkout?order=<orderId>` in the same signed-in browser. Obtain `orderId` from the order response in DevTools or Shop → Orders. Expect **بنتأكد من طلبك** and no credit.
5. For a confirmed decline, use the sandbox decline scenario supplied by your Paymob account manager. Paymob's public test credentials list success cards and wallets. A declined transaction on a still-open order shows **الدفع ما تمّش** with **كمّل الدفع**, which reopens the same Paymob checkout. Only a confirmed closed-unpaid order shows **ابدأ طلب جديد**. Either way the bank stays unchanged. Run `npx -y pnpm@10.34.3 build` followed by `node --test tests/paymob-shop.test.mjs` from the backend for deterministic pending, failed, mismatch, callback-redelivery and timeout checks against mocked Paymob HTTP. [Paymob sandbox testing notes](https://developers.paymob.com/paymob-docs/ai-solutions/ai-agent-skill)
6. Enable **هدية لصاحبك**, enter an Egyptian mobile number other than your own. Use an already verified second account for immediate delivery and a fresh phone for claim-on-sign-up. The receipt says **وصلت التوكنز لصاحب الرقم** once credited, or **هتوصل … أول ما يدخل** while waiting, and the buyer's balance stays the same. For a zero-cost gift, use an active 100% code matching the bundle. It completes locally even with the Paymob settings empty. Verify after the recipient signs in, then sign in again to confirm the gift was credited once.
