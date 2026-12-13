import { Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { DatabaseService } from "../../database/database.module.js";
import { id, type Contract } from "../contract.js";
import { GameplayIdentity } from "../platform/identity.js";
import { scoped } from "../platform/logging.js";
import { requireState } from "../platform/problem.js";

const PAGE = 10;
const PACK_CATEGORIES = 100;

type GameRow = {
  game_id: string;
  room_id: string;
  status: "active" | "finished" | "expired" | "failed";
  started_at: string;
  ended_at: string | null;
  team_one_name: string;
  team_two_name: string;
  team_one_score: string;
  team_two_score: string;
  team_number: number | null;
  joined_at: string;
};

// PostgreSQL's own text form of a timestamptz keeps the microseconds a JavaScript Date would drop.
const PG_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?[+-]\d{2}(?::\d{2})?$/;

/** [joinedAt, gameId] as base64url JSON; the page continues strictly after it, newest first. */
function readCursor(value: unknown): [string, string] | undefined {
  if (value === undefined) return undefined;
  let parts: unknown;
  try {
    requireState(typeof value === "string" && value.length <= 512, "INVALID_CURSOR", 400);
    parts = JSON.parse(Buffer.from(value as string, "base64url").toString());
  } catch {
    requireState(false, "INVALID_CURSOR", 400);
  }
  requireState(Array.isArray(parts) && parts.length === 2 && typeof parts[0] === "string" && PG_TIME.test(parts[0]), "INVALID_CURSOR", 400);
  const [at, game] = parts as [string, unknown];
  try {
    return [at, id(game)];
  } catch {
    return requireState(false, "INVALID_CURSOR", 400) as never;
  }
}

// A rejoin creates a new stint. Use its team and join time for the one history entry.
const latestStint = sql`NOT EXISTS (
  SELECT 1 FROM game_players later
  WHERE later.account_id = gp.account_id AND later.game_id = gp.game_id
    AND (later.joined_at, later.left_at IS NULL, later.room_member_id)
      > (gp.joined_at, gp.left_at IS NULL, gp.room_member_id)
)`;

/**
 * A signed-in account's own game history, read from its game_players rows (the host has one too).
 * Counted games: a question was opened and the game ended (finished or expired); platform failures
 * refunded the token and are left out. A running game is listed while the account is still in it. A win: the account's team ended with more points. Ties are not wins.
 */
@Injectable()
export class AccountHistory {
  constructor(
    private readonly database: DatabaseService,
    private readonly identity: GameplayIdentity,
  ) {}

  @scoped("account.history")
  async history(accountId: string, query: Record<string, unknown>): Promise<Contract<"AccountHistory">> {
    const cursor = readCursor(query.cursor);
    const { db } = this.database;
    // Like the profile routes, a banned account reads nothing here, even while it finishes a game.
    await this.identity.requireNotBanned(db, [accountId]);
    const after = cursor ? sql`AND (gp.joined_at, gp.game_id) < (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)` : sql``;
    const rows = (await db.execute(sql`
      SELECT g.id AS game_id, g.room_id, g.status, g.started_at, g.ended_at,
             g.team_one_name, g.team_two_name, g.team_one_score::text, g.team_two_score::text,
             gp.team_number, gp.joined_at::text AS joined_at
      FROM game_players gp JOIN games g ON g.id = gp.game_id
      WHERE gp.account_id = ${accountId} AND ${latestStint}
        -- A running game is listed only while the account still takes part; ended ones stay.
        AND ((g.status = 'active' AND gp.left_at IS NULL)
             OR (g.status <> 'active' AND g.first_question_opened_at IS NOT NULL AND g.status <> 'failed'))
        ${after}
      ORDER BY gp.joined_at DESC, gp.game_id DESC
      LIMIT ${PAGE + 1}`)).rows as GameRow[];
    const page = rows.slice(0, PAGE);
    const items = page.map((row) => {
      const scores = [BigInt(row.team_one_score), BigInt(row.team_two_score)];
      const team = row.team_number === 1 || row.team_number === 2 ? row.team_number : undefined;
      const ended = row.status === "finished" || row.status === "expired";
      const mine = team && scores[team - 1], theirs = team && scores[2 - team];
      return {
        gameId: row.game_id,
        roomId: row.room_id,
        status: row.status,
        startedAt: new Date(row.started_at).toISOString(),
        ...(row.ended_at ? { endedAt: new Date(row.ended_at).toISOString() } : {}),
        teams: [
          { number: 1, name: row.team_one_name, score: row.team_one_score },
          { number: 2, name: row.team_two_name, score: row.team_two_score },
        ],
        ...(team ? { teamNumber: team } : {}),
        ...(ended && team ? { outcome: mine! > theirs! ? "won" : mine! < theirs! ? "lost" : "tie" } : {}),
      } as Contract<"AccountGame">;
    });
    const last = page.at(-1);
    const nextCursor = rows.length > PAGE && last
      ? Buffer.from(JSON.stringify([last.joined_at, last.game_id])).toString("base64url")
      : undefined;
    if (cursor) return { items, ...(nextCursor ? { nextCursor } : {}) };

    // The first page also carries the totals and the packs played per category.
    const [totals] = (await db.execute(sql`
      SELECT count(*)::int AS played,
             count(*) FILTER (WHERE (gp.team_number = 1 AND g.team_one_score > g.team_two_score)
                                 OR (gp.team_number = 2 AND g.team_two_score > g.team_one_score))::int AS won
      FROM game_players gp JOIN games g ON g.id = gp.game_id
      WHERE gp.account_id = ${accountId} AND ${latestStint} AND g.status IN ('finished', 'expired') AND g.first_question_opened_at IS NOT NULL`)).rows as { played: number; won: number }[];
    const packs = (await db.execute(sql`
      SELECT p.category_id, count(DISTINCT p.pack_id)::int AS packs_played
      FROM account_pack_completions c
      JOIN game_packs p ON p.game_id = c.game_id AND p.board_position = c.board_position
      -- Progress counts packs that can still be played, matching the catalog's pack count.
      JOIN question_packs q ON q.id = p.pack_id AND q.publication_state = 'published' AND q.archived_at IS NULL
      WHERE c.account_id = ${accountId}
      GROUP BY p.category_id
      ORDER BY max(c.completed_at) DESC
      LIMIT ${PACK_CATEGORIES}`)).rows as { category_id: string; packs_played: number }[];
    return {
      gamesPlayed: totals?.played ?? 0,
      gamesWon: totals?.won ?? 0,
      packs: packs.map((row) => ({ categoryId: row.category_id, packsPlayed: row.packs_played })),
      items,
      ...(nextCursor ? { nextCursor } : {}),
    };
  }
}
