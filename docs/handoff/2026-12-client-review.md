# Handoff: client review fixes (December 2026)

Status as of 2026-12-12. This records what was built, merged and deployed for the client's review, what was tested and how, and what is still open. Read it before changing the shop, payments, sign-in, rooms or Admin.

## Status at a glance

**Finished and working on production (verified there):**
- All 13 PRs are merged and deployed: #157, #142, #141, #145, #143, #148, #146, #149, #160, #150, #147, #151 and #154.
- The API health check returned ok/ready after the final deploy.
- `WELCOME_PHONE_KEY` and `SHOP_PROMO_PHONE_KEY` are set. The boot logs show neither feature disabled.
- Paid checkout is intentionally off (no `PAYMOB_*` variables): the shop disables the pay button and shows «الدفع أونلاين مش متاح دلوقتي.».
- The Paymob callback refuses unsigned requests (401).

**Finished and verified by hand, but only on a local stack** (Chrome, local API, Paymob sandbox). The next session should repeat these on production (`sa7sa7.cc`) with real accounts:
1. **Sign-in.** A new phone account gets exactly 1 welcome token. Deleting the account and signing up again with the same phone does not grant another.
2. **Promo codes.** In Admin → Shop, create a 100% code for one bundle, then open `/tokens?code=CODE`. It should credit once; reusing the code should be refused; the 11th wrong code in a minute should be limited.
3. **Rooms.**
   - The host continues on a second real phone or laptop («كمّل من هنا») and removes their old guest seat.
   - Closing the room goes straight to Home.
   - Reopening a closed room's link shows «الغرفة اتقفلت».
4. **Question screen.** Image questions and clue cards look right on a real phone in landscape, a laptop and a TV, with nothing clipped and no scrolling.
5. **Fonts and flicker.** Cairo text and Lalezar artwork look right on a real phone. With reduced motion on, game screens don't flicker.
6. **Fullscreen.** On a laptop, the header button enters fullscreen, and leaving the room exits it.
7. **Contact form.** A foreign mobile is rejected, an Egyptian number (also in Arabic digits) is accepted, and Admin → Messages shows it as `+20…`.
8. **Promo posters.** In Admin → Public site → Promo posters, create two posters and check the Home slideshow: autoplay with reduced motion off, arrows, the CTA link, and that an expired or deactivated poster disappears.
9. **Admin.** New categories start hidden and can be reordered while hidden. CSV exports download and open correctly in Excel, including Arabic text. Editors cannot export.
10. **Gift receipt.** On a real phone, the phone number in the receipt displays correctly in right-to-left text.

**Built but not verifiable until a decision is made:**
- **Real (live) Paymob payments.** They need the client's live account, a code change (the code accepts only test keys), and a real public callback test. Sandbox flows were fully tested locally. See sections 3 and 5.
- **Wallet payments.** Not configured.
- **Real refunds and voids at Paymob.** Only mocked.

**Known gaps (decided, not bugs):**
- Abandoned checkouts and their promo holds are never closed.
- A held gift has no staff release action.
- There are no frontend component tests.

Details follow.

## 1. What is live on production

Every PR below is merged into `main` and deployed (Railway `api`, Vercel web). After the last deploy the production health check (`https://api.sa7sa7.cc/api/health/ready`) returned `{"status":"ok","database":"ready"}`.

| PR | What it does |
|---|---|
| #157 | Adds migrations 0020–0022 to `main`'s history. They were applied to production before their PRs merged, which made the API refuse to boot. Production has 23 migrations. |
| #142 | Admin media uploads log the cause of storage failures (sanitized code and status), correlated by `X-Request-Id`. |
| #141 | New categories start archived (hidden). Staff can reorder them in the single-section "All" view. Their drafts count in Home's "Unfinished drafts". |
| #145 | One welcome token per new phone account, keyed by `WELCOME_PHONE_KEY`, a separate secret from the OTP keyring (ADR 0028). |
| #143 | A host can take over their room on a second device and remove their old guest seat. A saved guest seat still works when account checks fail. Room closed/expired/revoked states show truthful cards. |
| #148 | Support form asks for an Egyptian mobile (the API still accepts requests without a phone, for the old app). One clue card per stage. Question image sizes adapt to laptop and TV. |
| #146 | Cairo for readable text, Lalezar only for artwork. |
| #160 | Fixes a game-screen flicker that #146 exposed. With reduced motion on, `FitBox` re-measured forever. Its column no longer transitions, and the loop is bounded. |
| #149 | Account menu, fullscreen button in the room header (leaving the room exits fullscreen), faster audio, focus handling in the category help dialog. |
| #150 | Promo posters managed in Admin → Public site, shown in a Home slideshow. The old hard-coded promotion popup is gone. Production has **no posters yet**, so Home shows no popup. |
| #147 | Zero-cost token orders with promo codes, promo links (`/tokens?code=…`), and a limit on wrong-code guessing (about 10 a minute per account). |
| #151 | Admin CSV exports for users, games, packs and payments. POST only, same-origin check, one export at a time, audited, formula-injection guard, phone redaction. |
| #154 | Paymob checkout (test mode only) and gifts. See section 3. |

## 2. Production configuration

Production `api` variables set during this work:
- `WELCOME_PHONE_KEY` and `SHOP_PROMO_PHONE_KEY` were set on 2026-12-12: random, 32 bytes, canonical base64, generated straight into Railway and never printed. The redeploy's boot logs show neither `WELCOME_GRANTS_DISABLED` nor `SHOP_PROMO_DISABLED`, so welcome tokens and free promo codes are on.
  - **Never rotate or lose either key.** A new promo key makes every phone look new, so phones could redeem a code again. A new welcome key makes deleted-and-recreated accounts eligible again. The owner was asked to copy both from Railway into their password manager; that was not confirmed.
- **No `PAYMOB_*` variables are on production, on purpose.** Paid checkout is off: `GET /shop/pricing` returns `paymentAvailable:false`, the shop disables the pay button and shows «الدفع أونلاين مش متاح دلوقتي.», and paid orders return 409 `PAYMENT_NOT_AVAILABLE`. Free promo orders work.
  - Switching paid checkout on needs the client's **live** Paymob account and the owner's approval. Never put the sandbox keys from `wt/paymob/web_app/backend/.env` on production. The code currently refuses live keys (it accepts only `egy_sk_test` / `egy_pk_test` prefixes), so going live is a code change plus a decision, not just variables.
  - `PAYMOB_API_KEY` is required whenever Paymob is on: payments are confirmed through authenticated lookups.

Production database: migrations 0000–0022 are applied and the runtime grants were verified. A backup taken just before 0020–0022 is at `~/sahsah-backups/prod-2026-12-09-before-0020-0022.dump` on the owner's machine. #147–#160 added no migrations.

## 3. Payments (#154): how it works

The most critical area. Read `docs/database/payment-workflows.md` and `docs/api/shop.md` before touching it.

- **Settlement.** A payment is settled only from Paymob's authenticated record of the transaction (`GET /api/acceptance/transactions/{id}` with a Bearer token). Callback (HMAC) and return-page data are never trusted for money. The amount, currency, integration ID and order reference must match the frozen order.
- **One credit per order.** The database enforces it: `token_ledger_entries.source_order_id` is UNIQUE, the composite FK `token_ledger_order_credit` ties the credit to a settled order, and the deferred trigger `check_order_funding` validates the funding transaction at commit.
- **Paths that can settle**, all through the same `process()`:
  - the callback (`POST /api/v1/payments/paymob/callback`), which records a receipt, then looks the transaction up;
  - the status poll (`GET /api/v1/shop/orders/:id`), with a 15-second inquiry cooldown per attempt;
  - background recovery every 30 s, only when Paymob is configured. Recovery has three lists, each with its own cursor and try/catch: queued receipts (backoff by age in 90-second slots, retried for up to 7 days), lost intentions (`initializing`/`unknown`, which open `intention_outcome_unknown` after 2 minutes), and pending `ready` orders 1 minute to 24 hours old (abandoned ones open no case).
  - The return redirect writes nothing. It always 303s to `/tokens/checkout?order=<uuid>`; the HMAC is advisory only.
- **Reversals.** Refunds and voids are recorded and an outcome never moves backward. A gift whose payment has a confirmed reversal, or unresolved reversal-shaped evidence, is **held** (not delivered) at both settlement and sign-in claim. A personal order with an already-confirmed reversal goes to review without a credit.
- **Buyer flow.**
  - A declined card leaves the same order open with «كمّل الدفع».
  - Ordering the same purchase again returns 409 `SHOP_ORDER_ALREADY_PENDING` (`reason: same_purchase`) with the open `orderId`, and the web takes the buyer back to it.
  - «ابدأ طلب جديد» sends `replacesPendingOrderId` to deliberately open a new order. The old one stays payable, and a payment on it still credits once.
  - A buyer can have at most 3 open paid orders created in the last 24 hours (`reason: open_order_limit`). The web shows «عندك ٣ طلبات مفتوحة…» and a link to the newest one.
- **Gifts.** A gift to a phone owned by an active, verified account is credited to that account at payment. Any other phone, including an account pending deletion, waits and is claimed exactly once at that phone's first verified sign-in, inside the sign-in transaction, next to the welcome grant. There is a 10% gift discount. The receipt says «وصلت…» when credited, «هتوصل … أول ما يدخل» when waiting, and «توصيل الهدية متوقف» when held.
- **Locks.** Lock order is provider-order advisory lock 7392 → gift-phone advisory lock 7391 → accounts (sorted) → order → promotion. Paymob I/O always runs outside transactions, on a separate 2-slot scheduler, so it never uses gameplay slots.

## 4. How it was verified

- **Automated checks.** Every PR's last commits passed backend `check`, `test` and `test:database`, and frontend `check`, `test` and `build`, plus CI. The #154 numbers were backend 108/108 (later targeted runs 25/25), database 17/17, frontend 27/27.
- **Reviews.** Each PR had a production-readiness review (Codex, then Sonnet) and was re-reviewed until no P0–P2 findings remained. #154 got four review rounds. One Codex review on 2026-12-10 surfaced P1s that were fixed; the review notes are in `../wt/prompts/reviews/` (outside the repo).
- **Hands-on UI tests in Chrome**, against a local stack. The local URLs are listed in section 6.
  - **#141:** create a hidden category, reorder it, check the drafts count changes and drops back.
  - **#143:** remove a guest seat; close a room and get no takeover flash; reopen a closed room and see the closed card.
  - **#148:** contact form rejects a Saudi number, accepts an Egyptian number in Arabic digits, and old-app requests without a phone still work.
  - **#149:** fullscreen enter and exit; help dialog focus.
  - **#150:** poster create and activate; uppercase `HTTPS://` link; uncropped image; autoplay, arrows and refetch on reopen; an expired poster disappears; the button disappears when there are no posters.
  - **#147:** promo link prefill; triple-click credits once; reuse refused; the 11th wrong code is limited; a rejected session goes to sign-in with no loop.
  - **#151:** all four exports; GET refused with 405; only one export at a time; audit rows written.
  - **#160:** zero style writes with reduced motion on.
  - **#154, with the Paymob sandbox** (published test card `5123450000000008`, CVV 123; expiry 01/39 approves and 05/39 declines; the 3DS emulator page then needs a click on Submit):
    - decline, then pay the same order;
    - reload: no second credit;
    - replace an open order;
    - gift to an existing account;
    - gift to a new number, credited at sign-up, and the buyer's receipt updates;
    - paid with the web app stopped, credited by recovery alone;
    - open-order cap message;
    - Paymob off: pay button disabled and free promo still works;
    - return redirect: tampered or malformed links stay on our site;
    - unsigned callback: 401.
  - **Production after the last deploy:** health ok, `paymentAvailable:false`, callback 401, `/tokens` pay button disabled with the note.

## 5. Not fully tested, and known gaps

Treat these as open. None was proven broken; they were simply not exercised, or were deferred on purpose.

**Payments (#154)**
- There is **no real Paymob callback** in any test: the local stack has no public URL, so the HMAC callback path is covered only by mocked tests. The settle-by-inquiry path was exercised for real.
- Wallet payments are not configured or tested. Refunds and voids were never done in the real sandbox (mocked only).
- Going live is not done: the code refuses live keys, and the live integration IDs, callback URL and HMAC are unknown. Verify Paymob's real callback field formats against the strict `callbackTransaction` schema in `shop/paymob.ts` before going live. A mismatch makes every callback a 401, though recovery would still settle.
- Abandoned checkouts are never closed, and their promo-code holds are never released. After 24 hours they stop counting toward the cap, but a held promo use stays used.
- A held gift (reversal evidence) has **no staff release action**. Resolving its review case in Admin does not release it, and evidence escalated more than 7 days ago is not retried.
- A pending refund or void transaction is not re-checked by recovery; only a later callback or inquiry updates it.
- Recovery handles one item per list per 30-second pass, so a large backlog drains slowly.
- The frontend has no component tests (only `.tsx` type checks), so the shop and checkout UI states rely on the manual tests above.
- In the gift receipt, the phone number is wrapped in Unicode direction isolates (U+2066/2069). Its rendering on real phones (RTL) was not checked.

**Other areas**
- **#143:** a real second physical device was not used; a second browser origin (`127.0.0.1` against `localhost`) stood in for it. Credential-expiry and renewal paths were checked by code review only.
- **#148:** question-image sizing at 1366×768, 1280×720, 844×390 and 1920×1080 was measured in headless Chrome by an agent, not checked by eye. The real phone landscape layout was not tried on a device.
- **#146 / #160:** typography was checked mostly at desktop widths. Resizing to phone width didn't work in the test browser, so phone portrait was not checked by eye.
- **#150:** the slow-network and offline behaviour of the poster popup was checked by code and tests, not by throttling the network.
- **#151:** the 120-second download deadline and Excel opening the Arabic CSVs were not tried by hand.
- **#145:** welcome grants with a real production sign-up have not been observed since the key was set. Check that the next new phone account gets exactly 1 token.
- **#147:** the promo-phone cleanup job (`clearEndedPromoPhones`) is covered only by tests.
- Mobile app (Flutter) PRs (#158, #159 and #163–#165) were done by other sessions and are not covered here. The mobile app's contact form sends no phone; the API still accepts that.

## 6. Practical notes for the next agent

- **Worktrees.** These are siblings of the repo under `../wt/`, one per PR, all merged now: `categories`, `admin-media`, `host-claim`, `welcome`, `fonts`, `zero-cost`, `support-question`, `polish`, `posters`, `exports` and `paymob`. `wt/mighist` held #157 and `wt/fonts` also has `fix/room-flicker` (#160). They can be cleaned up.
- **Railway.**
  - The `npx @railway/cli` wrapper hangs. Use the cached binary `~/.npm/_npx/d991ede4b4a6395c/node_modules/@railway/cli/bin/railway`, with `</dev/null`, run from `../wt/posters/web_app/backend`, the directory linked to the project.
  - Project `endearing-clarity`, environment `production`, services `api` and `Postgres`.
  - Railway auto-deploys `api` from `main` on backend changes; mobile-only commits show `SKIPPED`.
- **Migrations go before code.** Apply a migration to production only after its code is in `main`, or merge the migration history first. The API refuses to boot if the database has migrations its code doesn't know (that is what #157 fixed).
- **Local stack.** API on `:3001`, web on `:3000`, Admin on `:3002`. Local Postgres runs in Docker as `backend-postgres-1` on port 5433. Phone sign-in locally uses `--import ../wt/prompts/whatsapp-stub.mjs` with `OTP_STUB_FILE`, which writes the code to a file. `localhost` and `127.0.0.1` act as separate browser identities. Running a backend's `dist` from another worktree's directory picks up that directory's `.env` (Nest's `ConfigModule` reads the working directory's `.env`), which is how preview mode was used.
- **Memory is tight** (14 GB): run test suites with `--test-concurrency=2` and the frontend build alone with `NODE_OPTIONS=--max-old-space-size=3072`. Running many agents at once filled memory and crashed the session once.
- **Process rules.**
  - Every client-facing fix must be tried by hand in the UI before merging.
  - Ask before changing production variables or the database.
  - Use Claude in Chrome, not the built-in browser. Paymob's Pay button needs the Chrome window visible.
