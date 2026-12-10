import { and, eq, gt, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { SahsahDatabase } from "../../database/connection.js";
import {
  accounts, categories, gamePacks, gameQuestions, games, promotions, questionPacks,
  questions, staffAuditEvents, storePurchases, tokenLedgerEntries, tokenOrders,
} from "../../database/schema/index.js";
import { activeBan } from "../players/service.js";

const day = z.iso.date().refine((value) => !value.startsWith("0000-")).optional();
export const exportFilters = z.strictObject({ from: day, to: day })
  .refine(({ from, to }) => !from || !to || from <= to);
type Filters = z.infer<typeof exportFilters>;
type Cursor = { id: string; sortAt?: string };
type Page = { filters: Filters; cursor?: Cursor; limit: number };

function dateRange(column: AnyPgColumn, { from, to }: Filters) {
  return and(
    from ? sql`${column} >= (${from}::date::timestamp AT TIME ZONE 'Africa/Cairo')` : undefined,
    to ? sql`${column} < ((${to}::date + 1)::timestamp AT TIME ZONE 'Africa/Cairo')` : undefined,
  );
}

function sinceCursor(at: AnyPgColumn, id: AnyPgColumn, cursor?: Cursor) {
  return cursor ? sql`(${at}, ${id}) > (${cursor.sortAt}::timestamptz, ${cursor.id}::uuid)` : undefined;
}

function utc(value: AnyPgColumn | SQL) {
  return sql<string | null>`to_char((${value}) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

// The ledger's unique start debit is indexed by account and ties to the game's actual host.
const hosted = (db: SahsahDatabase) => db.select({
  gameCount: sql`count(*)`.as("game_count"),
  firstGame: sql`min(${games.startedAt})`.as("first_game"),
  lastGame: sql`max(${games.startedAt})`.as("last_game"),
}).from(tokenLedgerEntries)
  .innerJoin(games, eq(games.id, tokenLedgerEntries.gameId))
  .where(and(eq(tokenLedgerEntries.accountId, accounts.id), eq(tokenLedgerEntries.entryKind, "game_debit")))
  .as("hosted");

const users = {
  account_id: accounts.id,
  display_name: accounts.displayName,
  state: sql<string>`CASE WHEN ${accounts.state} = 'deleted' THEN 'deleted'
    WHEN ${activeBan()} THEN 'banned' ELSE ${accounts.state}::text END`,
  created_at_utc: utc(accounts.createdAt),
  token_balance: accounts.tokenBalance,
  games_hosted: sql<string>`hosted.game_count`,
  first_game_at_utc: utc(sql`hosted.first_game`),
  last_game_at_utc: utc(sql`hosted.last_game`),
};

const gameRows = {
  game_id: games.id,
  room_id: games.roomId,
  host_account_id: games.hostAccountId,
  category_names_ar: sql<string[]>`(
    SELECT coalesce(json_agg(${gamePacks.categoryNameAr} ORDER BY ${gamePacks.boardPosition}), '[]'::json)
    FROM ${gamePacks} WHERE ${gamePacks.gameId} = ${games.id}
  )`,
  started_at_utc: utc(games.startedAt),
  ended_at_utc: utc(games.endedAt),
  status: games.status,
  // Both competing sides are stored on every game, even when nobody has joined a side.
  team_count: sql<number>`num_nonnulls(${games.teamOneName}, ${games.teamTwoName})`,
  questions_played: sql<string>`(
    SELECT count(*) FROM ${gameQuestions}
    WHERE ${gameQuestions.gameId} = ${games.id} AND ${gameQuestions.firstOpenedAt} IS NOT NULL
  )`,
};

const packs = {
  category_name_ar: categories.nameAr,
  pack_id: questionPacks.id,
  pack_number: questionPacks.packNumber,
  status: sql<string>`CASE WHEN ${questionPacks.archivedAt} IS NOT NULL
    THEN 'archived' ELSE ${questionPacks.publicationState}::text END`,
  question_count: sql<string>`(
    SELECT count(*) FROM ${questions}
    WHERE ${questions.packId} = ${questionPacks.id} AND ${questions.retiredAt} IS NULL
  )`,
  times_played: sql<string>`(
    SELECT count(*) FROM ${gamePacks}
    WHERE ${gamePacks.packId} = ${questionPacks.id} AND EXISTS (
      SELECT 1 FROM ${gameQuestions}
      WHERE ${gameQuestions.gameId} = ${gamePacks.gameId}
        AND ${gameQuestions.boardPosition} = ${gamePacks.boardPosition}
        AND ${gameQuestions.firstOpenedAt} IS NOT NULL
    )
  )`,
  created_at_utc: utc(questionPacks.createdAt),
  last_published_at_utc: utc(sql`(
    SELECT ${staffAuditEvents.createdAt} FROM ${staffAuditEvents}
    WHERE ${staffAuditEvents.targetKind} = 'pack' AND ${staffAuditEvents.targetKey} = ${questionPacks.id}::text
      AND ${staffAuditEvents.actionCode} = 'content.pack.publish'
    ORDER BY ${staffAuditEvents.createdAt} DESC, ${staffAuditEvents.id} DESC
    LIMIT 1
  )`),
};

const payments = {
  order_id: tokenOrders.id,
  buyer_account_id: tokenOrders.buyerAccountId,
  beneficiary_account_id: tokenOrders.beneficiaryAccountId,
  created_at_utc: utc(tokenOrders.createdAt),
  token_quantity: tokenOrders.tokenQuantity,
  base_major_units: sql<string | null>`round(${tokenOrders.listSubtotalMinor}::numeric / 100, 2)`,
  discount_major_units: sql<string | null>`round((${tokenOrders.quantityDiscountMinor}::numeric + ${tokenOrders.additionalDiscountMinor}) / 100, 2)`,
  total_major_units: sql<string | null>`coalesce(round(${tokenOrders.totalMinor}::numeric / 100, 2), ${storePurchases.priceAmount})`,
  currency: sql<string | null>`coalesce(${tokenOrders.currency}, ${storePurchases.priceCurrency})`,
  promo_code: sql<string>`coalesce(${promotions.code}, '')`,
  status: tokenOrders.paymentState,
  payment_kind: sql<string>`CASE WHEN ${tokenOrders.totalMinor} = 0 THEN 'zero_cost'
    ELSE coalesce(${tokenOrders.settlementKind}::text, 'unsettled') END`,
};

export const datasets = {
  users: {
    columns: Object.keys(users),
    read: (db: SahsahDatabase, { filters, cursor, limit }: Page) =>
      db.select({ id: accounts.id, sortAt: accounts.createdAt, ...users })
        .from(accounts)
        .crossJoinLateral(hosted(db))
        .where(and(dateRange(accounts.createdAt, filters), sinceCursor(accounts.createdAt, accounts.id, cursor)))
        .orderBy(accounts.createdAt, accounts.id)
        .limit(limit),
  },
  games: {
    columns: Object.keys(gameRows),
    read: (db: SahsahDatabase, { filters, cursor, limit }: Page) =>
      db.select({ id: games.id, sortAt: games.startedAt, ...gameRows })
        .from(games)
        .where(and(dateRange(games.startedAt, filters), sinceCursor(games.startedAt, games.id, cursor)))
        .orderBy(games.startedAt, games.id)
        .limit(limit),
  },
  packs: {
    columns: Object.keys(packs),
    // The primary key covers all statuses. The created-at index only covers open drafts.
    read: (db: SahsahDatabase, { filters, cursor, limit }: Page) =>
      db.select({ id: questionPacks.id, ...packs })
        .from(questionPacks)
        .innerJoin(categories, eq(categories.id, questionPacks.categoryId))
        .where(and(dateRange(questionPacks.createdAt, filters), cursor ? gt(questionPacks.id, cursor.id) : undefined))
        .orderBy(questionPacks.id)
        .limit(limit),
  },
  payments: {
    columns: Object.keys(payments),
    read: (db: SahsahDatabase, { filters, cursor, limit }: Page) =>
      db.select({ id: tokenOrders.id, sortAt: tokenOrders.createdAt, ...payments })
        .from(tokenOrders)
        .leftJoin(promotions, eq(promotions.id, tokenOrders.appliedPromotionId))
        .leftJoin(storePurchases, eq(storePurchases.id, tokenOrders.settlementStorePurchaseId))
        .where(and(dateRange(tokenOrders.createdAt, filters), sinceCursor(tokenOrders.createdAt, tokenOrders.id, cursor)))
        .orderBy(tokenOrders.createdAt, tokenOrders.id)
        .limit(limit),
  },
};
