import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { accounts, phoneVerificationChallenges as challenges } from "../../database/schema/index.js";
import { accountIsBanned } from "../platform/identity.js";
import type { Tx } from "../platform/types.js";
import { SIGN_IN_PURPOSE } from "./proofs.js";

const purpose = sql`${challenges.purpose} = 'sign_in'`;
export function account(db: Tx, key: "phoneE164" | "id", value: string) {
  return db.select({
    accountId: accounts.id,
    displayName: accounts.displayName,
    avatarKey: accounts.avatarKey,
    phone: accounts.phoneE164,
    preferredLocale: accounts.preferredLocale,
    tokenBalance: accounts.tokenBalance,
    state: accounts.state,
    banned: accountIsBanned,
  }).from(accounts).where(eq(accounts[key], value)).limit(1).then(([row]) => row);
}

export function latestChallenge(db: Tx, phone: string) {
  return db.select({ createdAt: challenges.createdAt, sentAt: challenges.sentAt })
    .from(challenges).where(and(eq(challenges.phoneE164, phone), purpose))
    .orderBy(desc(challenges.createdAt), desc(challenges.id)).limit(1).then(([row]) => row);
}

export function recentPhoneSends(db: Tx, phone: string, since: string, limit: number) {
  return db.select({ sentAt: challenges.sentAt }).from(challenges)
    .where(and(eq(challenges.phoneE164, phone), purpose, gt(challenges.sentAt, since)))
    .orderBy(desc(challenges.createdAt), desc(challenges.id)).limit(limit);
}

export function recentSendCount(db: Tx, since: string) {
  return db.select({ total: count() }).from(challenges)
    .where(and(purpose, gt(challenges.createdAt, since))).then(([row]) => row!.total);
}

export function invalidateOpen(db: Tx, phone: string, now: string) {
  return db.update(challenges).set({ invalidatedAt: now }).where(and(
    eq(challenges.phoneE164, phone), purpose, isNull(challenges.consumedAt),
    isNull(challenges.invalidatedAt), gt(challenges.expiresAt, now),
  ));
}

export function lockedChallenge(db: Tx, challengeId: string) {
  return db.select().from(challenges).where(and(eq(challenges.id, challengeId), purpose))
    .for("update").then(([row]) => row);
}

export function updateChallenge(db: Tx, challengeId: string, values: Partial<typeof challenges.$inferInsert>) {
  return db.update(challenges).set(values).where(and(eq(challenges.id, challengeId), purpose));
}
