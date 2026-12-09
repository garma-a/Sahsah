# Player sign-in (phone + WhatsApp code)

Agreed contract for the phone sign-in API and the web sign-in screen. The backend PR implements it, adds it to `web_app/backend/src/gameplay/contracts/openapi.json` (then `pnpm types:contracts`), and the frontend mirrors it in `web_app/frontend/src/lib/api/types.ts`. Decision record: ADR 0026.

## Flow

1. The client asks for a code for a mobile number in any country. The backend sends a 6-digit code over WhatsApp (Meta Cloud API authentication template). Firebase never sends codes; Firebase Phone/SMS auth is not used.
2. The client sends the code back.
   - Known number: the backend returns a Firebase **custom token**.
   - New number: the backend returns a short-lived **sign-up ticket**; the client asks for a display name, then exchanges ticket + name for an account and a custom token.
3. The client calls Firebase `signInWithCustomToken`, keeps the Firebase session in the browser, and sends the Firebase **ID token** as `Authorization: Bearer …` to the API. The existing JWKS verifier (`GAMEPLAY_IDENTITY_*`) checks it; the `account_id` claim comes from the custom token's developer claims.

Only active in **phone mode**: `GAMEPLAY_IDENTITY_JWKS_URL` set (preview off). In preview mode every endpoint below answers `404 NOT_FOUND`, and preview endpoints keep their ADR 0017 behaviour. The two modes never coexist.

## Mode discovery

`GET /api/v1/site` gains a required field:

| Field | Type | Meaning |
| --- | --- | --- |
| `identityMode` | `"preview" \| "phone"` | Which sign-in flow the client shows. The client never shows both. |

## Endpoints

All are `POST`, JSON, `Cache-Control: private, no-store`, unknown fields rejected, and require `Idempotency-Key` (replay of the same key + body returns the first outcome and never sends a second message).

### `POST /api/v1/sign-in/codes`: send a code

Request `SignInCodeRequest`:

| Field | Type | Rule |
| --- | --- | --- |
| `phone` | string | E.164 (`^\+[1-9][0-9]{7,14}$` in the schema). The server also requires `libphonenumber-js/mobile` `isValidPhoneNumber(phone)` to be true, so only numbers its metadata classes as mobile pass. The client builds E.164 from the picked country (default Egypt, `+20`) and the national number; it normalises a leading trunk `0`, `+`/`00` international prefixes, spaces, dashes and Eastern Arabic digits, and checks with the same library and metadata before sending. |

`200` `SignInCodeSent`:

| Field | Type | Meaning |
| --- | --- | --- |
| `challengeId` | Id | Used by the verify call. |
| `expiresAt` | Time | Code lifetime: 5 minutes after sending. |
| `resendAfter` | Time | Earliest time a new code can be requested (60 s). The UI timer follows this, never a client constant. |
| `codeLength` | integer | Always 6 for now. |

A new code invalidates every older open `sign_in` challenge for the same phone.

### `POST /api/v1/sign-in/verifications`: check a code

Request `SignInVerificationRequest`: `challengeId` (Id), `code` (string, exactly 6 ASCII digits; the client converts Eastern Arabic digits).

`200` `SignInVerification`, discriminated by `outcome`:

- `{ "outcome": "signed_in", "customToken": string, "account": SignedInAccount }`
- `{ "outcome": "profile_required", "signUpTicket": string, "ticketExpiresAt": Time }`

A correct code consumes the challenge at once. The sign-up ticket is an opaque, HMAC-signed value (phone, challenge id, expiry, key version), valid 15 minutes, and is never stored in plain form. An idempotent replay mints a fresh custom token for the same account (receipts never store tokens).

### `POST /api/v1/sign-in/accounts`: finish sign-up for a new number

Request `SignUpRequest`: `signUpTicket` (string), `displayName` (string, trimmed, 1–80, same bound as membership names), `preferredLocale` (`"ar" | "franco"`, optional, default `"ar"`).

`200` `{ "outcome": "signed_in", "customToken": string, "account": SignedInAccount }`. If the phone already has an account (race or replay inside the ticket window), it signs in to that account and does not change its name.

### `GET /api/v1/me`: current account

Bearer ID token required. `200` `SignedInAccount`:

| Field | Type |
| --- | --- |
| `accountId` | Id |
| `displayName` | string |
| `avatarKey` | Avatar key or `null` for the default avatar |
| `phone` | string (E.164, the owner's own number, any country) |
| `preferredLocale` | `"ar" \| "franco"` |
| `tokenBalance` | integer ≥ 0: tokens the account holds now; starting a game spends one |

## Limits (server-enforced)

| Limit | Value | Where |
| --- | --- | --- |
| Code length / lifetime | 6 digits / 5 min | challenge row |
| Wrong guesses per code | 5 (`max_attempts`), counted under a row lock | challenge row |
| Resend cooldown | 60 s per phone | DB (latest challenge) |
| Codes sent per phone | 5 per rolling 24 h | DB count (`phone_verification_challenges_phone_history` index) |
| Codes per client address | 10 per hour | `GameplayRates` |
| Global WhatsApp sends | `WHATSAPP_OTP_DAILY_CAP` per rolling 24 h (default 50) | DB count |

No automatic retry ever re-sends a WhatsApp message. Banned accounts are refused before sending.

Numbers from every country are accepted. Meta bills each delivered authentication message at the recipient country's rate (some countries cost much more than Egypt), so `WHATSAPP_OTP_DAILY_CAP` is the spending ceiling. Sends from Meta's test number to its allowed test recipients are free.

## Problem codes (new)

Every code below needs its own Arabic text in `web_app/frontend/src/lib/api/problems.ts`. Suggested copy (Egyptian Arabic; the frontend owns the final wording):

| Code | Status | Extra fields | When | Suggested Arabic |
| --- | --- | --- | --- | --- |
| `INVALID_PHONE` | 400 | | Not a valid mobile number for its country | الرقم ده مش رقم موبايل صحيح. اتأكد من الدولة والرقم. |
| `RESEND_TOO_SOON` | 429 | `retryAt` | Inside the 60 s cooldown | استنى شوية قبل ما تطلب كود جديد. |
| `PHONE_DAILY_LIMIT` | 429 | `retryAt` | 5 codes in 24 h for this phone | طلبت أكواد كتير النهارده. جرّب تاني بكرة. |
| `OTP_SENDING_PAUSED` | 503 | | Global daily cap reached | مش قادرين نبعت أكواد دلوقتي. جرّب تاني بعد شوية. |
| `OTP_RECIPIENT_UNREACHABLE` | 422 | `retryAt` | Meta says the number cannot receive (not on WhatsApp / not a test recipient) | مقدرناش نوصل للرقم ده على واتساب. اتأكد إن عليه واتساب. |
| `OTP_DELIVERY_FAILED` | 502 | `retryAt` | Meta error, timeout or misconfiguration; the challenge is invalidated | مقدرناش نبعت الكود على واتساب. جرّب تاني كمان شوية. |
| `CODE_INCORRECT` | 422 | `attemptsRemaining` | Wrong code, attempts left | الكود مش صح. فاضل لك {n} محاولات. |
| `CODE_ATTEMPTS_EXHAUSTED` | 410 | | 5 wrong guesses | خلصت محاولاتك للكود ده. اطلب كود جديد. |
| `CODE_EXPIRED` | 410 | | Past `expiresAt`, consumed by another key, or replaced by a newer code | الكود ده مبقاش شغال. اطلب كود جديد. |
| `SIGN_UP_EXPIRED` | 410 | | Ticket invalid or older than 15 min | الوقت خلص. ابدأ تسجيل الدخول من الأول. |

Existing codes reused: `INVALID_INPUT`, `RATE_LIMITED`, `ACCOUNT_BANNED`, `NOT_FOUND`, `UNAUTHENTICATED`, `SERVICE_UNAVAILABLE`. In phone mode `UNAUTHENTICATED` means "sign in again", not "wrong passcode"; the frontend picks the text by `identityMode`.

`retryAt` and `attemptsRemaining` are added as optional properties of `Problem`.

## Configuration

Backend (`web_app/backend/.env.example`, placeholders only):

- `GAMEPLAY_IDENTITY_JWKS_URL=https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`, `GAMEPLAY_IDENTITY_ISSUER=https://securetoken.google.com/sa7sa7-prod`, `GAMEPLAY_IDENTITY_AUDIENCE=sa7sa7-prod`
- `FIREBASE_SERVICE_ACCOUNT_JSON` (base64 of the service-account key JSON)
- `WHATSAPP_GRAPH_VERSION`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_OTP_TEMPLATE_NAME`, `WHATSAPP_OTP_TEMPLATE_LANGUAGE` (default `ar`), `WHATSAPP_OTP_DAILY_CAP`
- `OTP_MAC_KEYS` (versioned keys, e.g. `1:<base64>,2:<base64>`) and `OTP_MAC_KEY_VERSION` (the one used for new codes); also signs sign-up tickets.
- `WELCOME_PHONE_KEY` (optional; base64 of at least 32 random bytes, different from every OTP key): fingerprints phones for the one-time welcome token (ADR 0028). Never rotate it. When unset, sign-up works but grants no welcome token, and boot logs a warning.

Phone mode fails fast if any listed backend variable is missing, except that `WHATSAPP_OTP_TEMPLATE_LANGUAGE` may be omitted (defaults to `ar`) and `WHATSAPP_OTP_DAILY_CAP` may be omitted (defaults to 50). Use `WHATSAPP_GRAPH_VERSION=v27.0` for the pinned Graph API version.

Frontend (build-time, public values): `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`.

## Out of scope here

Webhook, Firebase revocation checks, phone change, email backup (a later PR), Flutter (a later PR). Production stays in preview mode until the real WhatsApp number goes live.
