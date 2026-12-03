CREATE TABLE "account_profile_actions" (
	"account_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"request_digest" "bytea" NOT NULL,
	"display_name" text NOT NULL,
	"avatar_key" text,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "account_profile_actions_account_id_operation_id_pk" PRIMARY KEY("account_id","operation_id"),
	CONSTRAINT "account_profile_actions_digest" CHECK (octet_length(request_digest) = 32),
	CONSTRAINT "account_profile_actions_avatar_key" CHECK (avatar_key IN ('fanous', 'teapot', 'falafel', 'microphone', 'cassette', 'football', 'felucca', 'pyramid', 'film-reel', 'oud', 'tarboosh', 'cat'))
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "avatar_key" text;--> statement-breakpoint
ALTER TABLE "room_pack_selections" ADD COLUMN "substitution" text;--> statement-breakpoint
ALTER TABLE "room_pack_selections" ADD COLUMN "decision" text;--> statement-breakpoint
ALTER TABLE "room_pack_selections" ADD COLUMN "eligibility_basis" "bytea";--> statement-breakpoint
ALTER TABLE "account_profile_actions" ADD CONSTRAINT "account_profile_actions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_profile_actions_cleanup" ON "account_profile_actions" USING btree ("expires_at","account_id","operation_id");--> statement-breakpoint
CREATE INDEX "question_packs_startable_category" ON "question_packs" USING btree ("category_id","pack_number") WHERE publication_state = 'published' AND archived_at IS NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_avatar_key" CHECK (avatar_key IN ('fanous', 'teapot', 'falafel', 'microphone', 'cassette', 'football', 'felucca', 'pyramid', 'film-reel', 'oud', 'tarboosh', 'cat'));--> statement-breakpoint
ALTER TABLE "room_pack_selections" ADD CONSTRAINT "room_selection_resolution" CHECK ((substitution IS NULL OR substitution IN ('fresh', 'catalog')) AND (decision IS NULL OR decision IN ('repeat', 'unavailable')) AND (decision IS NOT DISTINCT FROM 'repeat') = (eligibility_basis IS NOT NULL) AND (eligibility_basis IS NULL OR octet_length(eligibility_basis)=32));