ALTER TABLE "promo_posters" ADD COLUMN "tag_franco" text;--> statement-breakpoint
ALTER TABLE "promo_posters" ADD COLUMN "title_franco" text;--> statement-breakpoint
ALTER TABLE "promo_posters" ADD COLUMN "body_franco" text;--> statement-breakpoint
ALTER TABLE "promo_posters" ADD COLUMN "link_label_franco" text;--> statement-breakpoint
ALTER TABLE "promo_posters" ADD CONSTRAINT "promo_posters_franco_bounds" CHECK (
    (title_franco IS NULL OR length(btrim(title_franco)) BETWEEN 1 AND 120)
    AND (body_franco IS NULL OR length(btrim(body_franco)) BETWEEN 1 AND 240)
    AND (tag_franco IS NULL OR length(btrim(tag_franco)) BETWEEN 1 AND 40)
    AND (link_label_franco IS NULL OR (link_url IS NOT NULL AND length(btrim(link_label_franco)) BETWEEN 1 AND 60))
  );