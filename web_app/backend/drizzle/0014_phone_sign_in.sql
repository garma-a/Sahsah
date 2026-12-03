CREATE TABLE "sign_in_receipts" (
	"operation_id" uuid PRIMARY KEY NOT NULL,
	"request_mac" "bytea" NOT NULL,
	"mac_key_version" smallint NOT NULL,
	"result" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sign_in_receipts_expiry" ON "sign_in_receipts" USING btree ("expires_at","operation_id");--> statement-breakpoint
CREATE INDEX "phone_verification_challenges_sign_in_sends" ON "phone_verification_challenges" USING btree ("created_at") WHERE purpose = 'sign_in';--> statement-breakpoint
CREATE INDEX "phone_verification_challenges_sign_in_redaction" ON "phone_verification_challenges" USING btree (coalesce("consumed_at", "expires_at"),"id") WHERE purpose = 'sign_in' AND redacted_at IS NULL;