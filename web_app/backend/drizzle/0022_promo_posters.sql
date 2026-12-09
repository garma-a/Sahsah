CREATE TABLE "promo_posters" (
	"id" uuid PRIMARY KEY NOT NULL,
	"image_asset_id" uuid NOT NULL,
	"tag" text,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"link_label" text,
	"link_url" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	CONSTRAINT "promo_posters_text_bounds" CHECK (length(btrim(title)) BETWEEN 1 AND 120 AND length(btrim(body)) BETWEEN 1 AND 240 AND (tag IS NULL OR length(btrim(tag)) BETWEEN 1 AND 40)),
	CONSTRAINT "promo_posters_link_pair" CHECK ((link_label IS NULL) = (link_url IS NULL)),
	CONSTRAINT "promo_posters_link_shape" CHECK (link_url IS NULL OR (length(link_url) <= 500 AND link_url ~ '^(https://[^[:space:]]+|/([^/[:space:]][^[:space:]]*)?)$' AND strpos(link_url, chr(92)) = 0 AND length(btrim(link_label)) BETWEEN 1 AND 60)),
	CONSTRAINT "promo_posters_window" CHECK ((starts_at IS NULL OR isfinite(starts_at)) AND (ends_at IS NULL OR isfinite(ends_at)) AND (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)),
	CONSTRAINT "promo_posters_position" CHECK (position >= 0)
);
--> statement-breakpoint
ALTER TABLE "promo_posters" ADD CONSTRAINT "promo_posters_image_asset_id_media_assets_id_fk" FOREIGN KEY ("image_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "promo_posters_order" ON "promo_posters" USING btree ("position","id");--> statement-breakpoint
CREATE INDEX "promo_posters_active_order" ON "promo_posters" USING btree ("position","id") WHERE is_active;--> statement-breakpoint
CREATE INDEX "promo_posters_active_start" ON "promo_posters" USING btree ("starts_at") WHERE is_active AND starts_at IS NOT NULL;