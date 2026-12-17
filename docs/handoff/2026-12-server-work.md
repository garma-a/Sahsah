# Handoff: server work (December 2026)

Written 2026-12-14 against `main` at `74b9f9b`, for whoever owns `web_app/` and the Railway hosting. It comes from a whole-repository audit. No server code was changed: the phone app's share is fixed in #193 and #194, and what is below needs the server, the hosting or the website.

How each item was found is stated. "Read" means found by reading the code, not reproduced: there was no local database. Live Railway values were not visible.

Site text fixes found later (draft placeholders on privacy and terms, Franco slides) are in [2026-12-content-fixes.md](2026-12-content-fixes.md).

## At a glance

| # | Item | Where | Priority |
| --- | --- | --- | --- |
| 1 | The API stays down after a short database break | backend | First |
| 2 | Some connections to the API never open | hosting | First |
| 3 | No scheduled database backup | hosting | First |
| 4 | 50 sign-in codes a day for everybody together | setting + alert | Before launch |
| 5 | Slow WhatsApp sends can block Home and joining | backend | Before launch |
| 6 | Players cannot ask to delete their account | backend, then app | Before store release |
| 7 | Tokens cannot be bought in the app | backend, then app | Before store release |
| 8 | One failed renewal stops the website's live room | website | Soon |
| 9 | Website and app tests never run on pull requests | CI | Soon |
| 10 | Wrong lines in two guides, test names on live Home | docs, dashboard | Small |

## 1. The API stays down after a short database break

- **Where:** `web_app/backend/src/database/connection.ts:70`, claimed from `src/gameplay/platform/runtime.ts:115`.
- **What happens:** One connection holds the advisory lock that proves this is the only API process. When it drops, its error listener sets `initialized = false` and `leaseLost = true`. Nothing sets them back, and nothing ends the process. From then on every transaction throws "Database is not ready." `/api/health` still answers 200; only `/api/health/ready` answers 503.
- **Effect:** A database restart stops the game for everyone until somebody restarts the API by hand.
- **Suggested fix:** When the lease is lost and the service is not closing, log it and exit with a non-zero code, so Railway starts a fresh process that claims the lock again. Do it for both paths: the listener, and the "lease was replaced" check inside `transaction()`.
- **Check the restart rule too:** A boot while the database is still down fails with `GAMEPLAY_DATABASE_UNAVAILABLE`. If `api` allows only a few retries, a longer outage would use them up. Either let it always restart or wait for the database at boot.
- **Done when:** A test ends the lock's backend with `pg_terminate_backend` and the process exits. On a staging copy, restarting Postgres brings the API back with no manual step.
- **Evidence:** Read.

## 2. Some connections to the API never open

- **Measured 2026-12-14 from one computer:** 20 requests each, 5 seconds allowed to connect. `https://api.sa7sa7.cc/api/health`: 17 worked, 3 never connected. `https://sa7sa7.cc/`: 20 of 20 worked. On 2026-12-12, 4 of 15 failed the same way.
- **What it means:** The failures happen before any HTTP is sent, so the API code never sees them. The website is behind Cloudflare; the API is a DNS-only record straight to Railway's edge.
- **Not known:** Whether it is only this network. Nobody has tested from another one yet.
- **Next step:** Run the same 20 tries from a phone network in Egypt and from a server elsewhere. If Egypt also fails, take it to Railway support with times, or try Cloudflare in front of the API. The deploy guide keeps the record unproxied so Railway can issue its certificate, and the live sockets and `TRUSTED_PROXY_HOPS=1` would need checking first.
- **The app today:** It retries once on a new connection (#188). That hides the problem; it does not remove it.

```sh
for i in $(seq 20); do curl -s -o /dev/null --connect-timeout 5 -w "%{http_code} %{time_connect}\n" https://api.sa7sa7.cc/api/health; done
```

## 3. No scheduled database backup

- **Where:** `docs/deployment/README.md`, "Backups". The Railway plan has no built-in backups.
- **What happens:** Backups are made by hand. The last one written down is from 2026-12-09, on one person's computer. A schedule kept outside this repository would not have been visible.
- **Effect:** A bad change or a lost disk can erase accounts, tokens and orders since the last manual copy.
- **Suggested fix:** Run the documented `pg_dump -Fc -d sahsah` and `pg_dumpall --roles-only` daily, inside Railway's private network so no public proxy is opened. Store them encrypted in a private bucket, with a limit on how long they are kept. The role dump contains password hashes.
- **Done when:** A dump appears every day, a missed one raises an alert, and one restore into an empty database was tested and written down.

## 4. 50 sign-in codes a day for everybody together

- **Where:** `web_app/backend/src/gameplay/sign-in/config.ts:33`, used in `service.ts:120`. Intended in ADR 0026, to limit the WhatsApp bill.
- **What happens:** `WHATSAPP_OTP_DAILY_CAP` defaults to 50 in 24 hours, for all players together. Person 51 gets `OTP_SENDING_PAUSED`. One address may request ten sends an hour, so one person trying different numbers can use all 50 in about five hours.
- **Suggested fix:** Set the variable from the budget and the expected players. Add a log line and an alert at about 80% and at the cap: today reaching it is saved as a receipt only. If strangers using it up is a worry, consider a lower limit per address, or a separate share for numbers that already have an account, so known players can always sign in.
- **Done when:** The live value is chosen on purpose, and someone is told before players are refused.
- **Evidence:** Read. The live value is unknown.

## 5. Slow WhatsApp sends can block Home and joining

- **Where:** `web_app/backend/src/gameplay/platform/http.ts` (lane choice) and `scheduler.ts:24`.
- **What happens:** With `DATABASE_POOL_MAX` at its default of 5, the public lane runs two requests at a time. Sign-in shares it with categories, site content, posters, prices and opening an invitation. A WhatsApp send may take up to 5 seconds (`whatsapp.ts:18`) and holds its place all that time. Waiting requests give up after 1.5 seconds with `WORK_BUDGET_EXHAUSTED`.
- **Effect:** Two slow sends at once make the whole Home page look broken.
- **Suggested fix:** Give sign-in its own scheduler, the way `payments` already has one in the same class.
- **Done when:** A test holds two sends open and `/categories` still answers.
- **Evidence:** Read.

## 6. Players cannot ask to delete their account

- **Why:** Apple and Google both require it for apps where people create accounts. Google also asks for a web page where it can be requested.
- **What exists:** The `account_deletion_requests` table, the `deletion_pending` and `deleted` account states, and a list of requests in the dashboard. Nothing in the API creates a request, and no dashboard action was found that confirms or completes one.
- **What is needed:**
  1. A signed-in, idempotent request and cancel, for example `POST` and `DELETE /v1/accounts/me/deletion-request`, plus its state in `GET /v1/me`.
  2. The staff steps that finish it.
  3. A page on `sa7sa7.cc` that explains it and starts it.
- **Rules already decided:** Q75 and Q86 in `docs/database/requirements.md` and `docs/database/operations-and-retention.md`: leave or end the active game first, show the exact tokens that will be lost and get a clear yes, and settle open payments before the final confirmation. How long records are kept is still undecided.
- **Then the app:** One button and a confirmation on the account page. It can be built as soon as the contract is in `docs/api/openapi.json`.

## 7. Tokens cannot be bought in the app

- **Decided:** ADR 0009. The app sells the personal 1, 2 and 5 bundles only through Apple and Google. Gifts and promo codes stay on the website.
- **What exists:** The design in `docs/database/native-store-billing.md` and the `store_products` and `store_purchases` tables. The API has no request for them, and the app's buy button explains that buying is not open yet.
- **What is needed:**
  1. List the store products on sale, and create a personal order before the purchase.
  2. Check the purchase with Apple or Google on the server, then credit the tokens once. Never trust the phone's word.
  3. Receive the stores' notices for late, refunded and cancelled purchases.
  4. Finish or consume the purchase after crediting. Google refunds a purchase not acknowledged within three days.
  5. Keep store test purchases away from real accounts.
- **Also needed:** The store accounts, products and server keys from the client.
- **Then the app:** Connect the buy button to the phone's store.

## 8. One failed renewal stops the website's live room

- **Where:** `web_app/frontend/src/lib/realtime/use-room-channel.ts:233`, the `credential_expiring` case.
- **What happens:** One minute before the host's sign-in runs out, the website renews it. If the internet drops at that moment, the `catch` stops the room and shows an error page, even though only the network failed. `connect()` a few lines below already tells the two apart: it stops only on a 401.
- **Suggested fix:** Use the same rule here. Stop on a 401, otherwise call `scheduleReconnect()`.
- **Related:** `membership_revoked` is also sent for an expired sign-in and for a passing server fault, with the true reason in `code` (`gateway.ts`, `revoke()` and `tick()`). The website stops for all of them. The app had the same mistake, which lost the host's game; #193 fixed it by reading `code`. A separate event for "removed" would stop the next client from repeating it.
- **Evidence:** Read.

## 9. Website and app tests never run on pull requests

- **Where:** `.github/workflows/web-app.yml`. The website job runs `check` and `build` but not `pnpm test`. Nothing runs for `mobile_app/`.
- **Suggested fix:** Add `pnpm test` to the website job. Add a job for `mobile_app/**` with `flutter analyze` and `flutter test` (180 tests, under a minute).
- **Note:** Two of the website's seven test files failed on the audit computer. One failed because the packages were not installed. The reason for the other is unknown, so run them once before making the job required.

## 10. Small things

- **`docs/deployment/README.md:74`** names `ADMIN_ENABLED`. The server no longer reads it: the dashboard is its own service (ADR 0021).
- **`README.md:22`** says accounts, the game and payments are not built yet. They are.
- **Live Home (dashboard, no code):** a category is called «تجريب كله ا» ("test all"), and the section «اللعاب جديدة» looks like a typo for «ألعاب جديدة».
- **Known already:** Abandoned checkouts keep their promo code forever. See `2026-12-client-review.md`. Fix it before real payments start.

## Not covered

The database migrations, the staff import, messages and home pages, and the catalogue code were not read. Nothing here was tested against a running server except item 2.
