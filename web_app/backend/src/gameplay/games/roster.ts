import { and, eq, isNull } from "drizzle-orm";
import * as s from "../../database/schema/index.js";
import { single, versionIncrement, writtenAtMost } from "../platform/invariant.js";
import type { GameplayOutbox } from "../platform/outbox.js";
import type { Game, Tx } from "../platform/types.js";

export function activePlayers(db: Tx, gameId: string) {
  return db
    .select()
    .from(s.gamePlayers)
    .where(and(eq(s.gamePlayers.gameId, gameId), isNull(s.gamePlayers.leftAt)));
}

export async function bumpRoster(db: Tx, outbox: GameplayOutbox, game: Game) {
  const updated = single(
    await db.update(s.games)
      .set({
        stateVersion: game.stateVersion + 1n,
        projectionVersion: game.projectionVersion + 1n,
      })
      .where(eq(s.games.id, game.id))
      .returning(),
    "GAME_ROSTER_UPDATED_ROW",
  );
  versionIncrement(game.stateVersion, updated.stateVersion);
  versionIncrement(game.projectionVersion, updated.projectionVersion);
  await outbox.hint(db, game.roomId, 0n, game.id, updated.projectionVersion);
}

export async function recordExposure(
  db: Tx, gameId: string, questionId: string, accountIds: string[], now: Date,
) {
  if (!accountIds.length) return;
  await writtenAtMost(
    db.insert(s.accountQuestionExposures)
      .values(accountIds.map((accountId) => ({
        accountId,
        questionId,
        firstGameId: gameId,
        firstExposedAt: now.toISOString(),
      })))
      .onConflictDoNothing()
      .returning(),
    accountIds.length,
    "ACCOUNTQUESTIONEXPOSURES_WRITE_COUNT",
  );
}
