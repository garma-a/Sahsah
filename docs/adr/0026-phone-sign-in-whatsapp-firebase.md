---
status: accepted
---

# Player phone sign-in uses WhatsApp codes and Firebase custom authentication

The gameplay backend verifies short-lived codes sent through Meta's WhatsApp Cloud API and then issues a Firebase custom token. Firebase Phone/SMS authentication stays disabled. The cost decision is to keep Firebase off Blaze, avoid SMS, and leave the WhatsApp payment method unset for now. Production stays in preview mode until the live WhatsApp number is ready. The API discovers phone mode from `GAMEPLAY_IDENTITY_JWKS_URL` and validates the required sign-in configuration at startup.

New numbers get a 15-minute sign-up ticket after verification. The client collects a display name at that point. The account write uses the unique phone number to recover the same account if another request completes sign-up first. Returning players go straight to the Firebase custom token.

On 2026-12-01, at the client's request, international mobile sign-in superseded the Egypt-only launch rule. The API requires E.164 shape (`^\+[1-9][0-9]{7,14}$`) and a successful `isValidPhoneNumber` check using `libphonenumber-js/mobile` metadata. PostgreSQL enforces E.164 shape for account, challenge and gift recipient phones. [Sign-in API contract](../api/sign-in.md)

The browser holds the Firebase session and sends an ID token to the API. Firebase copies the custom token's developer claim `account_id` to the top level of the ID token. The API validates the signature and claims locally with cached JWKS. `GameplayIdentity` checks account status and local bans on API requests. Provider revocation checks are deferred. [Firebase custom claims](https://firebase.google.com/docs/auth/admin/custom-claims) · [Firebase ID-token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

The code has six digits, expires five minutes after sending, and allows five wrong guesses under a row lock. A phone can request a resend after 60 seconds and receive five codes per rolling day. An address can request ten sends per rolling hour. The global rolling-day cap defaults to 50 and counts reservations before the HTTPS call, including ambiguous failures, to bound potential paid sends across process restarts. `WHATSAPP_OTP_DAILY_CAP` sets the cap. PostgreSQL stores the challenge and a receipt before the call. The API never retries Meta and a replay uses the stored outcome. After an interrupted send with an unknown outcome, the API records a delivery failure on replay. Receipts expire after seven days and contain no phone number, code, signed ticket, or custom token. A replay re-mints credentials from the stored outcome. A sign-up ticket retains its original expiry. [Sign-in API contract](../api/sign-in.md)

Meta prices each delivered authentication message at the recipient country's rate. The daily send cap bounds spending by limiting the number of chargeable messages. The amount charged depends on the mix of recipient countries.

The Meta sender uses Graph API `v27.0` through `WHATSAPP_GRAPH_VERSION` and passes the same code as the template body and copy-code URL button parameters. The synchronous response can report Meta's acceptance or rejection. Delivery-status webhooks are deferred. Maintenance redacts the phone, code MAC, and provider message ID 30 days after challenge consumption or expiry. [Meta authentication template payload](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/authentication-templates/copy-code-button-authentication-templates#sending-authentication-templates)

The flow lives in `gameplay/sign-in/` because it owns player identity acquisition, from requesting a code through reading the signed-in profile. It uses the existing gameplay HTTP protection, scheduling, identity verifier and maintenance lifecycle. Staff sign-in remains owned by AdminJS. See [ADR 0018](0018-feature-folders-and-action-pipeline.md).

## Accepted follow-up

An optional backup email will be verified with a code sent through Resend. It will also support backup sign-in and require verification of a new phone number, superseding the earlier support-only recovery rule for players who lose access to their phone. Email verification and backup sign-in are deferred.
