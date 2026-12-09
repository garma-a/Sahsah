---
status: accepted
---

# Credit one welcome token per verified phone

The phone sign-up transaction creates the account, records its welcome grant, and inserts a one-token credit. The existing ledger trigger projects the credit into the token bank before the sign-up receipt commits. Existing accounts and preview/passcode sign-in are outside this grant path.

A welcome grant is authorized by verified account creation. A free-campaign order represents a priced bundle with a discount and campaign limits. A complimentary credit represents a staff decision with an audit reason. A dedicated grant records the sign-up authorization directly, following the source-backed credit and ledger projection decisions. [ADR 0005](0005-source-backed-token-grants.md) · [ADR 0010](0010-ledger-projection-and-postgresql-integrity.md)

`welcome_grants` stores a unique, purpose-scoped HMAC-SHA256 fingerprint of the verified E.164 phone, its key version, and the receiving account ID. The ledger can reference each grant once and must credit exactly one token to that account. Deletion clears the phone from the account and retains the grant with the anonymized account and ledger history. The fingerprint uses the original version 1 secret in `OTP_MAC_KEYS`. Retain that version and its original bytes when rotating `OTP_MAC_KEY_VERSION` so the same phone always matches its recorded grant.

After migration 0020, run `db:grant-runtime` to give the runtime role SELECT and INSERT on the new table.

## Rollback SQL

Before the first welcome credit, put the statements inside this transaction in a new migration and run it with writers stopped. Restoring the previous check will fail if any welcome credit exists. After issuance, roll back the sign-up grant behavior with a build that retains migration 0020 and its ledger support so balances and grant history are preserved.

```sql
BEGIN;
ALTER TABLE token_ledger_entries
  DROP CONSTRAINT token_ledger_entries_effect_shape,
  ADD CONSTRAINT token_ledger_entries_effect_shape CHECK (
    (entry_kind = 'credit' AND amount > 0 AND game_id IS NULL
      AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL
      AND ((source_order_id IS NOT NULL AND source_order_settlement_kind IS NOT NULL AND staff_audit_event_id IS NULL)
        OR (source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NOT NULL
          AND reason_text IS NOT NULL AND length(btrim(reason_text)) > 0)))
    OR (entry_kind = 'game_debit' AND amount = -1 AND source_order_id IS NULL
      AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NULL
      AND game_id IS NOT NULL AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL)
    OR (entry_kind = 'game_restoration' AND amount = 1 AND source_order_id IS NULL
      AND source_order_settlement_kind IS NULL AND game_id IS NOT NULL AND source_debit_id IS NOT NULL
      AND source_debit_kind IS NOT NULL AND source_debit_kind = 'game_debit' AND restoration_reason IS NOT NULL)
    OR (entry_kind = 'deletion_forfeiture' AND amount < 0 AND source_order_id IS NULL
      AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NULL AND game_id IS NULL
      AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL
      AND reason_text IS NOT NULL AND length(btrim(reason_text)) > 0)
  );
-- Dropping the column also removes its foreign key, check and unique index.
ALTER TABLE token_ledger_entries DROP COLUMN welcome_grant_account_id;
DROP TABLE welcome_grants;
COMMIT;
```
