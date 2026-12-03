CREATE TABLE "pack_preview_grants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"pack_id" uuid NOT NULL,
	"staff_account_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pack_preview_grants_hash_shape" CHECK (octet_length("pack_preview_grants"."token_hash") = 32),
	CONSTRAINT "pack_preview_grants_expiry_order" CHECK ("pack_preview_grants"."expires_at" > "pack_preview_grants"."created_at")
);
--> statement-breakpoint
ALTER TABLE "pack_preview_grants" ADD CONSTRAINT "pack_preview_grants_pack_id_question_packs_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."question_packs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pack_preview_grants" ADD CONSTRAINT "pack_preview_grants_staff_account_id_staff_accounts_id_fk" FOREIGN KEY ("staff_account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pack_preview_grants_token_hash" ON "pack_preview_grants" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "pack_preview_grants_expiry" ON "pack_preview_grants" USING btree ("expires_at","id");--> statement-breakpoint
CREATE INDEX "pack_preview_grants_pack" ON "pack_preview_grants" USING btree ("pack_id");--> statement-breakpoint
CREATE INDEX "pack_preview_grants_staff" ON "pack_preview_grants" USING btree ("staff_account_id");