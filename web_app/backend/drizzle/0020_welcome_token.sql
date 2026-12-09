CREATE TABLE "welcome_grants" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"phone_fingerprint" "bytea" NOT NULL,
	"phone_fingerprint_key_version" smallint NOT NULL,
	CONSTRAINT "welcome_grants_fingerprint_shape" CHECK (octet_length(phone_fingerprint) = 32),
	CONSTRAINT "welcome_grants_fingerprint_key_version" CHECK (phone_fingerprint_key_version = 1)
);
--> statement-breakpoint
ALTER TABLE "token_ledger_entries" DROP CONSTRAINT "token_ledger_entries_effect_shape";--> statement-breakpoint
ALTER TABLE "token_ledger_entries" ADD COLUMN "welcome_grant_account_id" uuid;--> statement-breakpoint
ALTER TABLE "welcome_grants" ADD CONSTRAINT "welcome_grants_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "welcome_grants_phone_fingerprint" ON "welcome_grants" USING btree ("phone_fingerprint");--> statement-breakpoint
ALTER TABLE "token_ledger_entries" ADD CONSTRAINT "token_ledger_welcome_grant" FOREIGN KEY ("welcome_grant_account_id") REFERENCES "public"."welcome_grants"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "token_ledger_entries_welcome_grant" ON "token_ledger_entries" USING btree ("welcome_grant_account_id") WHERE welcome_grant_account_id IS NOT NULL;--> statement-breakpoint
ALTER TABLE "token_ledger_entries" ADD CONSTRAINT "token_ledger_entries_welcome_source" CHECK (welcome_grant_account_id IS NULL OR (
    entry_kind = 'credit' AND amount = 1 AND welcome_grant_account_id = account_id
    AND source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NULL
  ));--> statement-breakpoint
ALTER TABLE "token_ledger_entries" ADD CONSTRAINT "token_ledger_entries_effect_shape" CHECK ((entry_kind = 'credit' AND amount > 0 AND game_id IS NULL AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL AND ((source_order_id IS NOT NULL AND source_order_settlement_kind IS NOT NULL AND staff_audit_event_id IS NULL) OR (source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NOT NULL AND reason_text IS NOT NULL AND length(btrim(reason_text)) > 0) OR welcome_grant_account_id IS NOT NULL)) OR (entry_kind = 'game_debit' AND amount = -1 AND source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NULL AND game_id IS NOT NULL AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL) OR (entry_kind = 'game_restoration' AND amount = 1 AND source_order_id IS NULL AND source_order_settlement_kind IS NULL AND game_id IS NOT NULL AND source_debit_id IS NOT NULL AND source_debit_kind IS NOT NULL AND source_debit_kind = 'game_debit' AND restoration_reason IS NOT NULL) OR (entry_kind = 'deletion_forfeiture' AND amount < 0 AND source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NULL AND game_id IS NULL AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL AND reason_text IS NOT NULL AND length(btrim(reason_text)) > 0));