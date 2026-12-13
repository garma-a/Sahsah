ALTER TABLE "promotions" DROP CONSTRAINT "promotions_fixed_bundle";--> statement-breakpoint
ALTER TABLE "shop_settings" DROP CONSTRAINT "shop_settings_fixed_bundles";--> statement-breakpoint
ALTER TABLE "token_orders" DROP CONSTRAINT "token_orders_promo_fixed_bundle";--> statement-breakpoint
ALTER TABLE "token_orders" DROP CONSTRAINT "token_orders_list_total";--> statement-breakpoint
ALTER TABLE "token_orders" ADD COLUMN "uses_bundle_price" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_bundle_quantity" CHECK (eligible_bundle_quantity BETWEEN 1 AND 20);--> statement-breakpoint
ALTER TABLE "shop_settings" ADD CONSTRAINT "shop_settings_bundles" CHECK (CASE WHEN jsonb_typeof(bundles) = 'array' THEN
    jsonb_array_length(bundles) BETWEEN 1 AND 8
    AND NOT jsonb_path_exists(bundles, '$[*] ? (
      @.type() != "object"
      || !(exists(@.quantity)) || @.quantity.type() != "number"
      || @.quantity < 1 || @.quantity > 20 || @.quantity != @.quantity.floor()
      || !(exists(@.is_active)) || @.is_active.type() != "boolean"
      || !(exists(@.display_order)) || @.display_order.type() != "number"
      || @.display_order < 0 || @.display_order > 7 || @.display_order != @.display_order.floor()
      || (exists(@.price_minor) && (@.price_minor.type() != "number"
        || @.price_minor < 1 || @.price_minor > 10000000 || @.price_minor != @.price_minor.floor()))
    )')
  ELSE false END);--> statement-breakpoint
ALTER TABLE "token_orders" ADD CONSTRAINT "token_orders_promo_bundle_quantity" CHECK (applied_promotion_id IS NULL OR token_quantity BETWEEN 1 AND 20);--> statement-breakpoint
ALTER TABLE "token_orders" ADD CONSTRAINT "token_orders_list_total" CHECK (CASE
    WHEN uses_bundle_price THEN purchase_channel = 'paymob' AND price_tier_minimum_quantity IS NULL
      AND quantity_discount_bps = 0 AND list_subtotal_minor BETWEEN 1 AND 10000000
    WHEN purchase_channel = 'paymob' THEN list_subtotal_minor = token_quantity::numeric * base_unit_price_minor
    ELSE true END);--> statement-breakpoint
CREATE FUNCTION sahsah_internal.reject_order_bundle_price_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'accepted order price source is immutable' USING ERRCODE = '23514';
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION sahsah_internal.reject_order_bundle_price_change() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER token_orders_bundle_price_immutable
BEFORE UPDATE OF uses_bundle_price ON token_orders
FOR EACH ROW WHEN (NEW.uses_bundle_price IS DISTINCT FROM OLD.uses_bundle_price)
EXECUTE FUNCTION sahsah_internal.reject_order_bundle_price_change();
