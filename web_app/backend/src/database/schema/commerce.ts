// Database names and constraints follow the accepted v1.2 design.
// Cyclic foreign keys are evaluated lazily in pgTable extra configuration.
import * as t from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { appliedDiscountKind, gameRestorationReason, orderPaymentState, paymentTransactionKind, promoUsageState, promotionTrigger, settlementKind, tokenEntryKind, tokenOrderKind } from "./enums.js";
import { bytea } from "./types.js";
import type { QuantityTier, ShopBundle } from "./types.js";
import { games } from "./games.js";
import { accountDeletionRequests, accounts } from "./identity.js";
import { paymentEvents, paymentTransactions, storeProducts, storePurchases } from "./payments.js";
import { staffAuditEvents } from "./staff.js";

export const welcomeGrants = t.pgTable("welcome_grants", {
  accountId: t.uuid("account_id").primaryKey().references(() => accounts.id),
  phoneFingerprint: bytea("phone_fingerprint").notNull(),
  phoneFingerprintKeyVersion: t.smallint("phone_fingerprint_key_version").notNull(),
}, (table): t.PgTableExtraConfigValue[] => [
  t.uniqueIndex("welcome_grants_phone_fingerprint").on(table.phoneFingerprint),
  t.check("welcome_grants_fingerprint_shape", sql`octet_length(phone_fingerprint) = 32`),
  t.check("welcome_grants_fingerprint_key_version", sql`phone_fingerprint_key_version = 1`),
]);

export const tokenLedgerEntries = t.pgTable("token_ledger_entries", {
  id: t.uuid("id").primaryKey().notNull(),
  accountId: t.uuid("account_id").notNull(),
  entryKind: tokenEntryKind("entry_kind").notNull(),
  amount: t.integer("amount").notNull(),
  idempotencyKey: t.varchar("idempotency_key", { length: 160 }).unique().notNull(),
  sourceOrderId: t.uuid("source_order_id").unique(),
  sourceOrderSettlementKind: settlementKind("source_order_settlement_kind"),
  welcomeGrantAccountId: t.uuid("welcome_grant_account_id"),
  deletionRequestId: t.uuid("deletion_request_id").unique(),
  staffAuditEventId: t.uuid("staff_audit_event_id"),
  gameId: t.uuid("game_id"),
  sourceDebitId: t.uuid("source_debit_id"),
  sourceDebitKind: tokenEntryKind("source_debit_kind"),
  restorationReason: gameRestorationReason("restoration_reason"),
  reasonText: t.text("reason_text"),
  createdAt: t.timestamp("created_at", { withTimezone: true, mode: "string" }).default(sql`now()`).notNull(),
}, (table): t.PgTableExtraConfigValue[] => [
  t.uniqueIndex("token_ledger_entries_game_effect").on(table.gameId, table.entryKind),
  t.uniqueIndex("token_ledger_entries_typed_source").on(table.accountId, table.gameId, table.id, table.entryKind),
  t.index("token_ledger_entries_account_history").on(table.accountId, table.createdAt, table.id),
  t.uniqueIndex("token_ledger_entries_welcome_grant").on(table.welcomeGrantAccountId).where(sql`welcome_grant_account_id IS NOT NULL`),
  // One staff action may credit many accounts (bulk grant), but each account at most once.
  t.uniqueIndex("token_ledger_entries_staff_action_account").on(table.staffAuditEventId, table.accountId),
  t.foreignKey({
    name: "token_ledger_welcome_grant",
    columns: [table.welcomeGrantAccountId],
    foreignColumns: [welcomeGrants.accountId],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_ledger_restored_debit",
    columns: [table.accountId, table.gameId, table.sourceDebitId, table.sourceDebitKind],
    foreignColumns: [table.accountId, table.gameId, table.id, table.entryKind],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_ledger_staff_action",
    columns: [table.staffAuditEventId],
    foreignColumns: [staffAuditEvents.id],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_ledger_deletion_request",
    columns: [table.deletionRequestId, table.accountId],
    foreignColumns: [accountDeletionRequests.id, accountDeletionRequests.accountId],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_ledger_account",
    columns: [table.accountId],
    foreignColumns: [accounts.id],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_ledger_host",
    columns: [table.gameId, table.accountId],
    foreignColumns: [games.id, games.hostAccountId],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_ledger_order_credit",
    columns: [table.sourceOrderId, table.accountId, table.amount, table.sourceOrderSettlementKind],
    foreignColumns: [tokenOrders.id, tokenOrders.beneficiaryAccountId, tokenOrders.tokenQuantity, tokenOrders.settlementKind],
  }).onDelete("no action").onUpdate("no action"),
  t.check("token_ledger_entries_effect_shape", sql`(entry_kind = 'credit' AND amount > 0 AND game_id IS NULL AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL AND ((source_order_id IS NOT NULL AND source_order_settlement_kind IS NOT NULL AND staff_audit_event_id IS NULL) OR (source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NOT NULL AND reason_text IS NOT NULL AND length(btrim(reason_text)) > 0) OR welcome_grant_account_id IS NOT NULL)) OR (entry_kind = 'game_debit' AND amount = -1 AND source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NULL AND game_id IS NOT NULL AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL) OR (entry_kind = 'game_restoration' AND amount = 1 AND source_order_id IS NULL AND source_order_settlement_kind IS NULL AND game_id IS NOT NULL AND source_debit_id IS NOT NULL AND source_debit_kind IS NOT NULL AND source_debit_kind = 'game_debit' AND restoration_reason IS NOT NULL) OR (entry_kind = 'deletion_forfeiture' AND amount < 0 AND source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NULL AND game_id IS NULL AND source_debit_id IS NULL AND source_debit_kind IS NULL AND restoration_reason IS NULL AND reason_text IS NOT NULL AND length(btrim(reason_text)) > 0)`),
  t.check("token_ledger_entries_welcome_source", sql`welcome_grant_account_id IS NULL OR (
    entry_kind = 'credit' AND amount = 1 AND welcome_grant_account_id = account_id
    AND source_order_id IS NULL AND source_order_settlement_kind IS NULL AND staff_audit_event_id IS NULL
  )`),
  t.check("token_ledger_entries_deletion_source", sql`(entry_kind = 'deletion_forfeiture') = (deletion_request_id IS NOT NULL)`),
  t.check("token_ledger_entries_failure_reason", sql`restoration_reason IS DISTINCT FROM 'platform_failure' OR (staff_audit_event_id IS NOT NULL AND reason_text IS NOT NULL AND length(btrim(reason_text)) > 0)`),
  t.check("token_ledger_entries_automatic_restore", sql`restoration_reason IS DISTINCT FROM 'unopened_game' OR staff_audit_event_id IS NULL`),
]);

export const shopSettings = t.pgTable("shop_settings", {
  id: t.smallint("id").primaryKey().default(1).notNull(),
  currency: t.char("currency", { length: 3 }).default("EGP").notNull(),
  baseUnitPriceMinor: t.bigint("base_unit_price_minor", { mode: "bigint" }).default(sql`10000`).notNull(),
  giftDiscountBps: t.smallint("gift_discount_bps").notNull(),
  pricingVersion: t.bigint("pricing_version", { mode: "bigint" }).default(sql`1`).notNull(),
  updatedAt: t.timestamp("updated_at", { withTimezone: true, mode: "string" }).default(sql`now()`).notNull(),
  quantityTiers: t.jsonb("quantity_tiers").$type<QuantityTier[]>().default(sql`'[]'::jsonb`).notNull(),
  bundles: t.jsonb("bundles").$type<ShopBundle[]>().default(sql`'[{"quantity":1,"is_active":true,"display_order":0},{"quantity":2,"is_active":true,"display_order":1},{"quantity":5,"is_active":true,"display_order":2}]'::jsonb`).notNull(),
}, (table): t.PgTableExtraConfigValue[] => [
  t.check("shop_settings_singleton", sql`id = 1`),
  t.check("shop_settings_currency", sql`currency = 'EGP'`),
  t.check("shop_settings_positive_price", sql`base_unit_price_minor > 0`),
  t.check("shop_settings_gift_discount", sql`gift_discount_bps BETWEEN 0 AND 10000`),
  t.check("shop_settings_positive_version", sql`pricing_version > 0`),
  t.check("shop_settings_bounded_tiers", sql`jsonb_typeof(quantity_tiers) = 'array' AND jsonb_array_length(quantity_tiers) <= 20`),
  t.check("shop_settings_bundles", sql`CASE WHEN jsonb_typeof(bundles) = 'array' THEN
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
  ELSE false END`),
]);

export const promotions = t.pgTable("promotions", {
  id: t.uuid("id").primaryKey().notNull(),
  trigger: promotionTrigger("trigger").default("code").notNull(),
  code: t.varchar("code", { length: 64 }).unique(),
  discountBps: t.smallint("discount_bps").notNull(),
  eligibleBundleQuantity: t.integer("eligible_bundle_quantity").notNull(),
  startsAt: t.timestamp("starts_at", { withTimezone: true, mode: "string" }).notNull(),
  endsAt: t.timestamp("ends_at", { withTimezone: true, mode: "string" }).notNull(),
  maximumRedemptions: t.integer("maximum_redemptions"),
  perBuyerLimit: t.integer("per_buyer_limit").default(1),
  isActive: t.boolean("is_active").default(true).notNull(),
  phoneFingerprintKeyVersion: t.smallint("phone_fingerprint_key_version").default(1).notNull(),
}, (table): t.PgTableExtraConfigValue[] => [
  t.uniqueIndex("promotions_fingerprint_key_identity").on(table.id, table.phoneFingerprintKeyVersion),
  t.uniqueIndex("promotions_trigger_identity").on(table.id, table.trigger),
  // Staff list, newest campaign first.
  t.index("promotions_staff_list").on(table.startsAt, table.id),
  t.check("promotions_positive_fingerprint_key", sql`phone_fingerprint_key_version > 0`),
  t.check("promotions_trigger_shape", sql`(trigger = 'code' AND code IS NOT NULL AND length(btrim(code)) > 0) OR (trigger = 'automatic_free' AND code IS NULL AND discount_bps = 10000)`),
  t.check("promotions_discount", sql`discount_bps BETWEEN 1 AND 10000`),
  t.check("promotions_valid_window", sql`ends_at > starts_at`),
  t.check("promotions_global_limit", sql`maximum_redemptions IS NULL OR maximum_redemptions > 0`),
  t.check("promotions_buyer_limit", sql`per_buyer_limit IS NULL OR per_buyer_limit > 0`),
  t.check("promotions_bundle_quantity", sql`eligible_bundle_quantity BETWEEN 1 AND 20`),
]);

export const tokenOrders = t.pgTable("token_orders", {
  id: t.uuid("id").primaryKey().notNull(),
  buyerAccountId: t.uuid("buyer_account_id").notNull(),
  orderKind: tokenOrderKind("order_kind").notNull(),
  beneficiaryAccountId: t.uuid("beneficiary_account_id"),
  tokenQuantity: t.integer("token_quantity").notNull(),
  currency: t.char("currency", { length: 3 }),
  pricingVersion: t.bigint("pricing_version", { mode: "bigint" }),
  usesBundlePrice: t.boolean("uses_bundle_price").default(false).notNull(),
  priceTierMinimumQuantity: t.smallint("price_tier_minimum_quantity"),
  baseUnitPriceMinor: t.bigint("base_unit_price_minor", { mode: "bigint" }),
  quantityDiscountBps: t.smallint("quantity_discount_bps"),
  listSubtotalMinor: t.bigint("list_subtotal_minor", { mode: "bigint" }),
  quantityDiscountMinor: t.bigint("quantity_discount_minor", { mode: "bigint" }),
  offerSubtotalMinor: t.bigint("offer_subtotal_minor", { mode: "bigint" }),
  additionalDiscountKind: appliedDiscountKind("additional_discount_kind"),
  additionalDiscountBps: t.smallint("additional_discount_bps"),
  appliedPromotionId: t.uuid("applied_promotion_id"),
  appliedPromotionTrigger: promotionTrigger("applied_promotion_trigger"),
  additionalDiscountMinor: t.bigint("additional_discount_minor", { mode: "bigint" }),
  totalMinor: t.bigint("total_minor", { mode: "bigint" }),
  paymentState: orderPaymentState("payment_state").default("pending").notNull(),
  verifiedPaidAt: t.timestamp("verified_paid_at", { withTimezone: true, mode: "string" }),
  zeroTotalAcceptedAt: t.timestamp("zero_total_accepted_at", { withTimezone: true, mode: "string" }),
  idempotencyKey: t.uuid("idempotency_key").notNull(),
  requestDigest: bytea("request_digest").notNull(),
  createdAt: t.timestamp("created_at", { withTimezone: true, mode: "string" }).default(sql`now()`).notNull(),
  recipientPhoneE164: t.varchar("recipient_phone_e164", { length: 20 }),
  giftNote: t.text("gift_note"),
  recipientBoundAt: t.timestamp("recipient_bound_at", { withTimezone: true, mode: "string" }),
  recipientPhoneRedactedAt: t.timestamp("recipient_phone_redacted_at", { withTimezone: true, mode: "string" }),
  giftNoteRedactedAt: t.timestamp("gift_note_redacted_at", { withTimezone: true, mode: "string" }),
  settlementKind: settlementKind("settlement_kind"),
  settlementPaymentTransactionId: t.uuid("settlement_payment_transaction_id"),
  settlementPaymentKind: paymentTransactionKind("settlement_payment_kind"),
  settlementVerificationEventId: t.uuid("settlement_verification_event_id"),
  settledAt: t.timestamp("settled_at", { withTimezone: true, mode: "string" }),
  purchaseChannel: t.varchar("purchase_channel", { length: 24 }).default("paymob").notNull(),
  storeProductId: t.uuid("store_product_id"),
  nativeVerifiedAt: t.timestamp("native_verified_at", { withTimezone: true, mode: "string" }),
  settlementStorePurchaseId: t.uuid("settlement_store_purchase_id"),
}, (table): t.PgTableExtraConfigValue[] => [
  t.uniqueIndex("token_orders_buyer_request").on(table.buyerAccountId, table.idempotencyKey),
  t.index("token_orders_buyer_history").on(table.buyerAccountId, table.createdAt, table.id),
  t.uniqueIndex("token_orders_promo_identity").on(table.id, table.buyerAccountId, table.appliedPromotionId),
  t.uniqueIndex("token_orders_credit_source_identity").on(table.id, table.beneficiaryAccountId, table.tokenQuantity, table.settlementKind),
  t.index("token_orders_gift_claim_lookup").on(table.recipientPhoneE164, table.id),
  t.index("token_orders_beneficiary_history").on(table.beneficiaryAccountId, table.createdAt, table.id),
  t.uniqueIndex("token_orders_buyer_identity").on(table.id, table.buyerAccountId),
  // Staff order list, newest first, and its per-promotion filter / "is this promotion referenced" check.
  t.index("token_orders_staff_list").on(table.createdAt, table.id),
  t.index("token_orders_promotion_list").on(table.appliedPromotionId, table.createdAt, table.id).where(sql`applied_promotion_id IS NOT NULL`),
  t.foreignKey({
    name: "token_orders_buyer",
    columns: [table.buyerAccountId],
    foreignColumns: [accounts.id],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_orders_beneficiary",
    columns: [table.beneficiaryAccountId],
    foreignColumns: [accounts.id],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_orders_promotion",
    columns: [table.appliedPromotionId, table.appliedPromotionTrigger],
    foreignColumns: [promotions.id, promotions.trigger],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_orders_settlement_payment",
    columns: [table.settlementPaymentTransactionId, table.id, table.settlementPaymentKind],
    foreignColumns: [paymentTransactions.id, paymentTransactions.orderId, paymentTransactions.transactionKind],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "token_orders_settlement_proof",
    columns: [table.settlementVerificationEventId, table.settlementPaymentTransactionId],
    foreignColumns: [paymentEvents.id, paymentEvents.transactionId],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "native_orders_product",
    columns: [table.storeProductId, table.purchaseChannel, table.tokenQuantity],
    foreignColumns: [storeProducts.id, storeProducts.provider, storeProducts.tokenQuantity],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "native_order_purchase",
    columns: [table.settlementStorePurchaseId, table.id, table.buyerAccountId, table.tokenQuantity, table.purchaseChannel, table.storeProductId],
    foreignColumns: [storePurchases.id, storePurchases.intendedOrderId, storePurchases.buyerAccountId, storePurchases.verifiedTokenQuantity, storePurchases.provider, storePurchases.storeProductId],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "native_order_proof",
    columns: [table.settlementVerificationEventId, table.settlementStorePurchaseId],
    foreignColumns: [paymentEvents.id, paymentEvents.nativePurchaseId],
  }).onDelete("no action").onUpdate("no action"),
  t.check("token_orders_store_channel", sql`settlement_kind IS DISTINCT FROM 'native_store' OR purchase_channel IN ('apple_app_store','google_play')`),
  t.check("token_orders_free_channel", sql`settlement_kind IS DISTINCT FROM 'zero_cost' OR (purchase_channel = 'paymob' AND total_minor = 0)`),
  t.check("token_orders_paid_channel", sql`settlement_kind IS DISTINCT FROM 'payment' OR (purchase_channel = 'paymob' AND total_minor > 0)`),
  t.check("token_orders_proof_presence", sql`(settlement_kind IS NOT NULL AND settlement_kind IN ('payment','native_store')) = (settlement_verification_event_id IS NOT NULL)`),
  t.check("token_orders_native_source_presence", sql`(settlement_kind IS NOT DISTINCT FROM 'native_store') = (settlement_store_purchase_id IS NOT NULL)`),
  t.check("token_orders_web_payment_source", sql`CASE WHEN settlement_kind = 'payment' THEN settlement_payment_transaction_id IS NOT NULL AND settlement_payment_kind IS NOT NULL AND settlement_payment_kind IN ('payment','capture') ELSE settlement_payment_transaction_id IS NULL AND settlement_payment_kind IS NULL END`),
  t.check("token_orders_native_settlement_kind", sql`(settlement_kind IS NOT DISTINCT FROM 'native_store') = (payment_state = 'store_verified')`),
  t.check("token_orders_free_settlement_kind", sql`(settlement_kind IS NOT DISTINCT FROM 'zero_cost') = (payment_state = 'not_required')`),
  t.check("token_orders_paid_settlement_kind", sql`(settlement_kind IS NOT DISTINCT FROM 'payment') = (payment_state = 'paid')`),
  t.check("token_orders_settlement_time_pair", sql`(settlement_kind IS NULL) = (settled_at IS NULL)`),
  t.check("token_orders_channel_fields", sql`CASE WHEN purchase_channel = 'paymob' THEN store_product_id IS NULL AND native_verified_at IS NULL AND payment_state IN ('pending','paid','not_required','cancelled') ELSE store_product_id IS NOT NULL AND order_kind = 'personal' AND payment_state IN ('pending','cancelled','store_verified') END`),
  t.check("token_orders_native_quote_absent", sql`purchase_channel = 'paymob' OR (currency IS NULL AND pricing_version IS NULL AND base_unit_price_minor IS NULL AND quantity_discount_bps IS NULL AND list_subtotal_minor IS NULL AND quantity_discount_minor IS NULL AND offer_subtotal_minor IS NULL AND additional_discount_kind IS NULL AND additional_discount_bps IS NULL AND additional_discount_minor IS NULL AND total_minor IS NULL AND price_tier_minimum_quantity IS NULL AND applied_promotion_id IS NULL AND applied_promotion_trigger IS NULL)`),
  t.check("token_orders_web_quote_required", sql`purchase_channel <> 'paymob' OR (currency IS NOT NULL AND pricing_version IS NOT NULL AND base_unit_price_minor IS NOT NULL AND quantity_discount_bps IS NOT NULL AND list_subtotal_minor IS NOT NULL AND quantity_discount_minor IS NOT NULL AND offer_subtotal_minor IS NOT NULL AND additional_discount_kind IS NOT NULL AND additional_discount_bps IS NOT NULL AND additional_discount_minor IS NOT NULL AND total_minor IS NOT NULL)`),
  t.check("token_orders_phone_redaction_order", sql`recipient_phone_redacted_at IS NULL OR (recipient_bound_at IS NOT NULL AND recipient_phone_redacted_at >= recipient_bound_at)`),
  t.check("token_orders_note_redaction", sql`gift_note_redacted_at IS NULL OR (order_kind = 'gift' AND gift_note IS NULL AND gift_note_redacted_at >= created_at)`),
  t.check("token_orders_funding_time_order", sql`settled_at IS NULL OR settled_at >= coalesce(verified_paid_at, zero_total_accepted_at, native_verified_at)`),
  t.check("token_orders_paid_time_order", sql`verified_paid_at IS NULL OR verified_paid_at >= created_at`),
  t.check("token_orders_request_digest_shape", sql`octet_length(request_digest) = 32`),
  t.check("token_orders_quantity_cap", sql`token_quantity BETWEEN 1 AND 20`),
  t.check("token_orders_currency", sql`purchase_channel <> 'paymob' OR (currency = 'EGP')`),
  t.check("token_orders_price_basis", sql`purchase_channel <> 'paymob' OR (pricing_version > 0 AND base_unit_price_minor > 0)`),
  t.check("token_orders_discount_bounds", sql`purchase_channel <> 'paymob' OR (quantity_discount_bps BETWEEN 0 AND 10000 AND additional_discount_bps BETWEEN 0 AND 10000)`),
  t.check("token_orders_list_total", sql`CASE
    WHEN uses_bundle_price THEN purchase_channel = 'paymob' AND price_tier_minimum_quantity IS NULL
      AND quantity_discount_bps = 0 AND list_subtotal_minor BETWEEN 1 AND 10000000
    WHEN purchase_channel = 'paymob' THEN list_subtotal_minor = token_quantity::numeric * base_unit_price_minor
    ELSE true END`),
  t.check("token_orders_quantity_reduction", sql`purchase_channel <> 'paymob' OR (quantity_discount_minor = round(list_subtotal_minor::numeric * quantity_discount_bps / 10000))`),
  t.check("token_orders_offer_total", sql`purchase_channel <> 'paymob' OR (offer_subtotal_minor = list_subtotal_minor - quantity_discount_minor)`),
  t.check("token_orders_extra_reduction", sql`purchase_channel <> 'paymob' OR (additional_discount_minor = round(offer_subtotal_minor::numeric * additional_discount_bps / 10000))`),
  t.check("token_orders_payable_total", sql`purchase_channel <> 'paymob' OR (total_minor = offer_subtotal_minor - additional_discount_minor AND total_minor >= 0)`),
  t.check("token_orders_beneficiary_shape", sql`(order_kind = 'personal' AND beneficiary_account_id IS NOT NULL AND beneficiary_account_id = buyer_account_id) OR (order_kind = 'gift' AND (beneficiary_account_id IS NULL OR beneficiary_account_id <> buyer_account_id))`),
  t.check("token_orders_one_extra_discount", sql`purchase_channel <> 'paymob' OR ((additional_discount_kind = 'none' AND additional_discount_bps = 0) OR (additional_discount_kind = 'gift' AND order_kind = 'gift' AND additional_discount_bps > 0) OR (additional_discount_kind = 'promo_code' AND additional_discount_bps > 0 AND applied_promotion_id IS NOT NULL))`),
  t.check("token_orders_promotion_trigger_pair", sql`(applied_promotion_id IS NULL) = (applied_promotion_trigger IS NULL)`),
  t.check("token_orders_promotion_application", sql`purchase_channel <> 'paymob' OR ((applied_promotion_trigger IS NULL AND additional_discount_kind <> 'promo_code') OR (applied_promotion_trigger = 'code' AND additional_discount_kind = 'promo_code') OR (applied_promotion_trigger = 'automatic_free' AND additional_discount_kind <> 'promo_code' AND total_minor = 0))`),
  t.check("token_orders_promo_bundle_quantity", sql`applied_promotion_id IS NULL OR token_quantity BETWEEN 1 AND 20`),
  t.check("token_orders_free_campaign_required", sql`purchase_channel <> 'paymob' OR (total_minor <> 0 OR applied_promotion_id IS NOT NULL)`),
  t.check("token_orders_payment_marker", sql`(payment_state = 'paid') = (verified_paid_at IS NOT NULL)`),
  t.check("token_orders_zero_marker", sql`(payment_state = 'not_required') = (zero_total_accepted_at IS NOT NULL)`),
  t.check("token_orders_settlement_amount", sql`purchase_channel <> 'paymob' OR ((total_minor = 0 AND payment_state IN ('not_required', 'cancelled')) OR (total_minor > 0 AND payment_state IN ('pending', 'paid', 'cancelled')))`),
  t.check("token_orders_zero_acceptance_order", sql`zero_total_accepted_at IS NULL OR zero_total_accepted_at >= created_at`),
  t.check("token_orders_tier_snapshot", sql`price_tier_minimum_quantity IS NULL OR price_tier_minimum_quantity BETWEEN 1 AND token_quantity`),
  t.check("token_orders_gift_fields", sql`(order_kind = 'personal' AND recipient_phone_e164 IS NULL AND gift_note IS NULL AND recipient_bound_at IS NULL AND recipient_phone_redacted_at IS NULL AND gift_note_redacted_at IS NULL) OR (order_kind = 'gift' AND ((beneficiary_account_id IS NULL) = (recipient_bound_at IS NULL)) AND ((recipient_phone_redacted_at IS NULL AND recipient_phone_e164 IS NOT NULL AND recipient_phone_e164 ~ '^\\+[1-9][0-9]{7,14}$') OR (recipient_phone_redacted_at IS NOT NULL AND recipient_phone_e164 IS NULL AND beneficiary_account_id IS NOT NULL)))`),
  t.check("token_orders_gift_binding_order", sql`recipient_bound_at IS NULL OR recipient_bound_at >= created_at`),
  t.check("token_orders_settlement_presence", sql`(payment_state IN ('paid', 'not_required', 'store_verified')) = (settlement_kind IS NOT NULL)`),
  t.check("token_orders_settlement_order", sql`settled_at IS NULL OR settled_at >= created_at`),
  t.check("token_orders_purchase_channel", sql`purchase_channel IN ('paymob', 'apple_app_store', 'google_play')`),
  t.check("token_orders_native_verification_marker", sql`(payment_state = 'store_verified') = (native_verified_at IS NOT NULL)`),
  t.check("token_orders_native_verification_order", sql`native_verified_at IS NULL OR native_verified_at >= created_at`),
]);

export const promoUsages = t.pgTable("promo_usages", {
  orderId: t.uuid("order_id").primaryKey().notNull(),
  promotionId: t.uuid("promotion_id").notNull(),
  buyerAccountId: t.uuid("buyer_account_id").notNull(),
  state: promoUsageState("state").default("held").notNull(),
  heldAt: t.timestamp("held_at", { withTimezone: true, mode: "string" }).default(sql`now()`).notNull(),
  consumedAt: t.timestamp("consumed_at", { withTimezone: true, mode: "string" }),
  releasedAt: t.timestamp("released_at", { withTimezone: true, mode: "string" }),
  releaseReason: t.text("release_reason"),
  buyerPhoneFingerprint: bytea("buyer_phone_fingerprint"),
  phoneFingerprintKeyVersion: t.smallint("phone_fingerprint_key_version").notNull(),
  phoneFingerprintClearedAt: t.timestamp("phone_fingerprint_cleared_at", { withTimezone: true, mode: "string" }),
}, (table): t.PgTableExtraConfigValue[] => [
  t.index("promo_usages_global_counts").on(table.promotionId, table.state),
  t.index("promo_usages_buyer_counts").on(table.promotionId, table.buyerAccountId, table.state),
  t.index("promo_usages_phone_allowance").on(table.promotionId, table.buyerPhoneFingerprint, table.state).where(sql`buyer_phone_fingerprint IS NOT NULL`),
  t.foreignKey({
    name: "promo_usages_order_identity",
    columns: [table.orderId, table.buyerAccountId, table.promotionId],
    foreignColumns: [tokenOrders.id, tokenOrders.buyerAccountId, tokenOrders.appliedPromotionId],
  }).onDelete("no action").onUpdate("no action"),
  t.foreignKey({
    name: "promo_usage_fingerprint_key",
    columns: [table.promotionId, table.phoneFingerprintKeyVersion],
    foreignColumns: [promotions.id, promotions.phoneFingerprintKeyVersion],
  }).onDelete("no action").onUpdate("no action"),
  t.check("promo_usages_fingerprint_redaction_order", sql`phone_fingerprint_cleared_at IS NULL OR phone_fingerprint_cleared_at >= held_at`),
  t.check("promo_usages_fingerprint_shape", sql`buyer_phone_fingerprint IS NULL OR octet_length(buyer_phone_fingerprint) = 32`),
  t.check("promo_usages_fingerprint_presence", sql`(buyer_phone_fingerprint IS NULL) = (phone_fingerprint_cleared_at IS NOT NULL)`),
  t.check("promo_usages_state_times", sql`(state = 'held' AND consumed_at IS NULL AND released_at IS NULL) OR (state = 'consumed' AND consumed_at IS NOT NULL AND released_at IS NULL) OR (state = 'released' AND consumed_at IS NULL AND released_at IS NOT NULL)`),
  t.check("promo_usages_consumption_order", sql`consumed_at IS NULL OR consumed_at >= held_at`),
  t.check("promo_usages_release_order", sql`released_at IS NULL OR (released_at >= held_at AND (consumed_at IS NULL OR released_at >= consumed_at))`),
  t.check("promo_usages_release_reason", sql`state <> 'released' OR (release_reason IS NOT NULL AND length(btrim(release_reason)) > 0)`),
]);
