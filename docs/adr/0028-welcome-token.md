---
status: accepted
---

# Credit one welcome token per verified phone

The phone sign-up transaction creates the account, records its welcome grant, and inserts a one-token credit. The existing ledger trigger projects the credit into the token bank before the sign-up receipt commits. Existing accounts and preview/passcode sign-in are outside this grant path.

A welcome grant is authorized by verified account creation. A free-campaign order represents a priced bundle with a discount and campaign limits. A complimentary credit represents a staff decision with an audit reason. A dedicated grant records the sign-up authorization directly, following the source-backed credit and ledger projection decisions. [ADR 0005](0005-source-backed-token-grants.md) · [ADR 0010](0010-ledger-projection-and-postgresql-integrity.md)

`welcome_grants` stores a unique, purpose-scoped HMAC-SHA256 fingerprint of the verified E.164 phone, its key version, and the receiving account ID. The ledger can reference each grant once and must credit exactly one token to that account. Deletion clears the phone from the account and retains the grant with the anonymized account and ledger history. The fingerprint is HMAC-SHA256 under `WELCOME_PHONE_KEY`, a dedicated secret outside the OTP keyring (base64, at least 32 bytes, different from every OTP key). Operators can then retire or replace sign-in keys without touching welcome eligibility. Never rotate or lose `WELCOME_PHONE_KEY`: a different key makes every credited phone look new. If it is unset, welcome grants are off: sign-in and sign-up still work, accounts are created without a grant or credit, and boot logs one `WELCOME_GRANTS_DISABLED` warning. A set but malformed value fails boot like the OTP settings. The stored key version stays 1 until a future key change defines a migration path.

After migration 0020, run `db:grant-runtime` to give the runtime role SELECT and INSERT on the new table.

## Rollback

Migration 0020 is applied in production, and builds refuse to boot when their migration journal lacks an applied migration. Roll back the behavior with the application, never the schema:

1. Fastest, no deploy: unset `WELCOME_PHONE_KEY` on the API and restart. Sign-up keeps working and stops granting; existing grants, ledger entries and balances stay.
2. Or redeploy an earlier build whose migration journal includes 0020 (`main` carries it). Builds from before 0020 cannot boot against the migrated database.

Do not drop `welcome_grants` or the ledger column: that needs a build containing both 0020 and a compensating migration that no longer queries the dropped objects. Restoring the earlier ledger check also fails once any welcome credit exists. No such migration is planned.

The runtime role cannot tell a verified sign-up from any other insert into `welcome_grants`; the database checks the amount, recipient and one-grant-per-phone rules, and the verified-ticket check lives in the sign-up path. Binding grants to stored sign-up evidence needs a new migration and is deferred.
