import { Injectable } from "@nestjs/common";
import { randomInt, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Request } from "express";
import { DatabaseService } from "../../database/database.module.js";
import { accounts, phoneVerificationChallenges, tokenLedgerEntries, welcomeGrants } from "../../database/schema/index.js";
import { output, type Contract } from "../contract.js";
import { freshTime } from "../platform/clock.js";
import { clientAddress } from "../platform/http.js";
import { log, scoped } from "../platform/logging.js";
import { equalProof } from "../platform/proof.js";
import { requireState } from "../platform/problem.js";
import { GameplayRates, sourceKey } from "../platform/rates.js";
import { RoomReceipts } from "../platform/receipts.js";
import { GameplayRuntime } from "../platform/runtime.js";
import type { Tx } from "../platform/types.js";
import * as queries from "./challenges.js";
import { WELCOME_PHONE_FINGERPRINT_KEY_VERSION } from "./config.js";
import {
  CLIENT_HOURLY_LIMIT, CODE_LENGTH, CODE_MS, DAY_MS, OTP_ATTEMPTS, PHONE_DAILY_LIMIT, RESEND_MS,
  SIGN_IN_PURPOSE, SignInProofs, TICKET_MS,
} from "./proofs.js";
import { problem, SignInReceipt, throwProblem, type SignInResult } from "./receipts.js";
import { claimGifts, lockGiftPhone } from "../shop/gifts.js";
import { WhatsAppSender } from "./whatsapp.js";

const time = (ms: number) => new Date(ms).toISOString();
type Account = NonNullable<Awaited<ReturnType<typeof queries.account>>>;
type Route = "codes" | "verifications" | "accounts";

@Injectable()
export class SignInService {
  private readonly rates = new GameplayRates();
  // Only scheduled public requests reach this map. Each entry lives for one in-flight send.
  private readonly sending = new Map<string, { phone: string; outcome: Promise<SignInResult> }>();

  constructor(
    private readonly database: DatabaseService,
    private readonly runtime: GameplayRuntime,
    private readonly operations: RoomReceipts,
    private readonly whatsapp: WhatsAppSender,
  ) {}

  private get config() {
    const config = this.runtime.signIn;
    requireState(config, "NOT_FOUND", 404);
    return config;
  }

  private operation(req: Request) {
    try { return this.operations.operation(req); }
    catch { requireState(false, "INVALID_INPUT", 400); }
  }

  private receipt(operation: string, route: Route, body: object) {
    return new SignInReceipt(operation, route, body, new SignInProofs(this.config), this.config.keyVersion);
  }

  private async run(operation: string, route: Route, body: object, execute: (db: Tx, now: number) => Promise<SignInResult>) {
    const receipt = this.receipt(operation, route, body);
    const outcome = await this.database.transaction(async (db) => {
      const old = await receipt.read(db);
      if (old) return old;
      const now = (await freshTime(db)).getTime();
      return receipt.save(db, await execute(db, now), now);
    });
    if (outcome.kind === "problem") throwProblem(outcome);
    return outcome;
  }

  @scoped("sign-in.send")
  async send(req: Request, body: Contract<"SignInCodeRequest">): Promise<Contract<"SignInCodeSent">> {
    const operation = this.operation(req);
    const existing = this.sending.get(operation);
    requireState(!existing || existing.phone === body.phone, "OPERATION_CONFLICT");
    const outcome = existing?.outcome ?? this.sendNew(operation, body, sourceKey(clientAddress(req)));
    if (!existing) this.sending.set(operation, { phone: body.phone, outcome });
    try {
      const result = await outcome;
      if (result.kind === "problem") throwProblem(result);
      requireState(result.kind === "sent", "SERVICE_UNAVAILABLE", 503);
      return result.response;
    } finally {
      if (!existing) this.sending.delete(operation);
    }
  }

  private async sendNew(operation: string, body: Contract<"SignInCodeRequest">, source: string): Promise<SignInResult> {
    const { phone } = body;
    const config = this.config;
    const receipt = this.receipt(operation, "codes", body);
    const code = String(randomInt(10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");
    const challengeId = randomUUID();
    const reserved = await this.database.transaction(async (db) => {
      const old = await receipt.read(db);
      if (old?.kind === "pending") {
        // The only sender for this operation has exited. Its delivery status is unknown.
        const now = await freshTime(db);
        await queries.updateChallenge(db, old.challengeId, { invalidatedAt: now.toISOString() });
        return receipt.finish(db, problem("OTP_DELIVERY_FAILED"));
      }
      if (old) return old;

      // Serialize global cap reservations across phones. Release before the HTTPS call.
      await db.execute(sql`select pg_advisory_xact_lock(7390, 0)`);
      const now = (await freshTime(db)).getTime();
      const owner = await queries.account(db, "phoneE164", phone);
      if (owner?.banned) return receipt.save(db, problem("ACCOUNT_BANNED"), now);
      const since = time(now - DAY_MS);
      const latest = await queries.latestChallenge(db, phone);
      if (latest) {
        const retry = Date.parse(latest.sentAt ?? latest.createdAt) + RESEND_MS;
        if (retry > now) return receipt.save(db, problem("RESEND_TOO_SOON", { retryAt: time(retry) }), now);
      }
      const sends = await queries.recentPhoneSends(db, phone, since, PHONE_DAILY_LIMIT);
      if (sends.length === PHONE_DAILY_LIMIT) {
        const retryAt = time(Date.parse(sends.at(-1)!.sentAt!) + DAY_MS);
        return receipt.save(db, problem("PHONE_DAILY_LIMIT", { retryAt }), now);
      }
      if (await queries.recentSendCount(db, since) >= config.dailyCap)
        return receipt.save(db, problem("OTP_SENDING_PAUSED"), now);
      this.rates.takeWindow(source, CLIENT_HOURLY_LIMIT, 3_600_000);

      await queries.invalidateOpen(db, phone, time(now));
      const otpMac = new SignInProofs(config).code(config.keyVersion, challengeId, phone, code);
      requireState(otpMac, "SERVICE_UNAVAILABLE", 503);
      await db.insert(phoneVerificationChallenges).values({
        id: challengeId, accountId: owner?.accountId, phoneE164: phone, purpose: SIGN_IN_PURPOSE,
        otpMac, macKeyVersion: config.keyVersion, maxAttempts: OTP_ATTEMPTS,
        createdAt: time(now), expiresAt: time(now + CODE_MS),
      });
      return receipt.save(db, { kind: "pending", challengeId }, now);
    });
    if (reserved.kind !== "pending") return reserved;

    const started = performance.now();
    const delivery = await this.whatsapp.send(config, phone, code);
    if (delivery.messageId)
      log.info("sign-in.whatsapp", { count: 1, durationMs: Math.round(performance.now() - started) });
    return this.database.transaction(async (db) => {
      const now = (await freshTime(db)).getTime();
      if (delivery.code) {
        await queries.updateChallenge(db, challengeId, { invalidatedAt: time(now) });
        // The failed attempt still holds the resend cooldown; tell the client when it ends.
        return receipt.finish(db, problem(delivery.code, { retryAt: time(now + RESEND_MS) }));
      }
      const expiresAt = time(now + CODE_MS);
      await queries.updateChallenge(db, challengeId, { sentAt: time(now), expiresAt, providerMessageId: delivery.messageId });
      return receipt.finish(db, {
        kind: "sent",
        response: { challengeId, expiresAt, resendAfter: time(now + RESEND_MS), codeLength: CODE_LENGTH },
      });
    });
  }

  @scoped("sign-in.verify")
  async verify(req: Request, body: Contract<"SignInVerificationRequest">): Promise<Contract<"SignInVerification">> {
    const proofs = new SignInProofs(this.config);
    const outcome = await this.run(this.operation(req), "verifications", body, async (db) => {
      const row = await queries.lockedChallenge(db, body.challengeId);
      const now = (await freshTime(db)).getTime();
      if (!row?.sentAt || !row.phoneE164 || row.invalidatedAt || row.consumedAt || Date.parse(row.expiresAt) <= now)
        return problem("CODE_EXPIRED");
      if (row.attempts >= row.maxAttempts) return problem("CODE_ATTEMPTS_EXHAUSTED");
      const expected = proofs.code(row.macKeyVersion, row.id, row.phoneE164, body.code);
      if (!expected) return problem("CODE_EXPIRED");
      if (!equalProof(row.otpMac, expected)) {
        const attempts = row.attempts + 1;
        await queries.updateChallenge(db, row.id, { attempts });
        const attemptsRemaining = row.maxAttempts - attempts;
        return attemptsRemaining ? problem("CODE_INCORRECT", { attemptsRemaining }) : problem("CODE_ATTEMPTS_EXHAUSTED");
      }
      await lockGiftPhone(db, row.phoneE164);
      const owner = await queries.account(db, "phoneE164", row.phoneE164);
      await queries.updateChallenge(db, row.id, {
        accountId: owner?.accountId, verifiedAt: time(now), consumedAt: time(now),
      });
      if (owner?.banned) return problem("ACCOUNT_BANNED");
      if (owner) {
        await claimGifts(db, owner.accountId, row.phoneE164);
        return { kind: "account", accountId: owner.accountId };
      }
      return { kind: "profile", challengeId: row.id, expiresAt: time(now + TICKET_MS), version: this.config.keyVersion };
    });
    if (outcome.kind === "profile") {
      const row = await this.database.db.query.phoneVerificationChallenges.findFirst({
        columns: { phoneE164: true },
        where: (challenge, { eq }) => eq(challenge.id, outcome.challengeId),
      });
      requireState(row?.phoneE164, "SERVICE_UNAVAILABLE", 503);
      const ticket = proofs.ticket(outcome.version, outcome.challengeId, row.phoneE164, Date.parse(outcome.expiresAt));
      requireState(ticket, "SERVICE_UNAVAILABLE", 503);
      return { outcome: "profile_required", signUpTicket: ticket, ticketExpiresAt: outcome.expiresAt };
    }
    requireState(outcome.kind === "account", "SERVICE_UNAVAILABLE", 503);
    return this.signedIn(outcome.accountId);
  }

  @scoped("sign-in.account")
  async signUp(req: Request, body: Contract<"SignUpRequest">): Promise<Contract<"SignInSignedIn">> {
    const config = this.config;
    const proofs = new SignInProofs(config);
    const operation = this.operation(req);
    // A ticket cannot authorize another custom token after its original expiry.
    const ticket = proofs.readTicket(body.signUpTicket, Date.now());
    requireState(ticket, "SIGN_UP_EXPIRED", 410);
    const outcome = await this.run(operation, "accounts", body, async (db, now) => {
      if (ticket.expiresAt <= now) return problem("SIGN_UP_EXPIRED");
      await lockGiftPhone(db, ticket.phone);
      const id = randomUUID();
      const [created] = await db.insert(accounts).values({
        id, phoneE164: ticket.phone, phoneVerifiedAt: time(now), displayName: body.displayName,
        preferredLocale: body.preferredLocale ?? "ar", firebaseProjectId: config.projectId, firebaseUid: id,
      }).onConflictDoNothing({ target: accounts.phoneE164 }).returning({ id: accounts.id });
      if (created) {
        // No WELCOME_PHONE_KEY means no fingerprint: the account is created without a welcome grant.
        const phoneFingerprint = proofs.welcomePhoneFingerprint(ticket.phone);
        const [grant] = phoneFingerprint ? await db.insert(welcomeGrants).values({
          accountId: created.id,
          phoneFingerprint,
          phoneFingerprintKeyVersion: WELCOME_PHONE_FINGERPRINT_KEY_VERSION,
        }).onConflictDoNothing({ target: welcomeGrants.phoneFingerprint }).returning({ accountId: welcomeGrants.accountId }) : [];
        if (grant) {
          await db.insert(tokenLedgerEntries).values({
            id: randomUUID(), accountId: created.id, entryKind: "credit", amount: 1,
            welcomeGrantAccountId: grant.accountId, idempotencyKey: `welcome-grant:${grant.accountId}`,
          });
        }
        await claimGifts(db, created.id, ticket.phone);
        return { kind: "account", accountId: created.id };
      }
      const owner = await queries.account(db, "phoneE164", ticket.phone);
      requireState(owner, "SERVICE_UNAVAILABLE", 503);
      if (owner.banned) return problem("ACCOUNT_BANNED");
      await claimGifts(db, owner.accountId, ticket.phone);
      return { kind: "account", accountId: owner.accountId };
    });
    requireState(outcome.kind === "account", "SERVICE_UNAVAILABLE", 503);
    return this.signedIn(outcome.accountId);
  }

  private profile({ accountId, displayName, avatarKey, phone, preferredLocale, tokenBalance, state, banned }: Account) {
    requireState(state === "active", "UNAUTHENTICATED", 401);
    requireState(!banned, "ACCOUNT_BANNED", 403);
    return output("SignedInAccount", { accountId, displayName, avatarKey, phone, preferredLocale, tokenBalance });
  }

  async me(accountId: string) {
    const row = await queries.account(this.database.db, "id", accountId);
    requireState(row, "UNAUTHENTICATED", 401);
    return this.profile(row);
  }

  private async signedIn(id: string): Promise<Contract<"SignInSignedIn">> {
    const account = await this.me(id);
    let customToken: string;
    try { customToken = await this.config.auth.createCustomToken(id, { account_id: id }); }
    catch { requireState(false, "SERVICE_UNAVAILABLE", 503); }
    return { outcome: "signed_in", customToken, account };
  }
}
