import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { signInReceipts } from "../../database/schema/identity.js";
import { schemas, uuid } from "../contract.js";
import { single } from "../platform/invariant.js";
import { GameplayProblem, requireState } from "../platform/problem.js";
import { equalProof } from "../platform/proof.js";
import type { Tx } from "../platform/types.js";
import { RECEIPT_MS, SignInProofs } from "./proofs.js";

const statuses = {
  ACCOUNT_BANNED: 403,
  RESEND_TOO_SOON: 429,
  PHONE_DAILY_LIMIT: 429,
  OTP_SENDING_PAUSED: 503,
  OTP_RECIPIENT_UNREACHABLE: 422,
  OTP_DELIVERY_FAILED: 502,
  CODE_INCORRECT: 422,
  CODE_ATTEMPTS_EXHAUSTED: 410,
  CODE_EXPIRED: 410,
  SIGN_UP_EXPIRED: 410,
} as const;

const failure = z.object({
  kind: z.literal("problem"),
  code: z.enum(Object.keys(statuses) as (keyof typeof statuses)[]),
  retryAt: schemas.Time.optional(),
  attemptsRemaining: z.number().int().min(1).max(4).optional(),
});


const result = z.discriminatedUnion("kind", [
  failure,
  z.object({ kind: z.literal("pending"), challengeId: uuid }),
  z.object({ kind: z.literal("sent"), response: schemas.SignInCodeSent }),
  z.object({ kind: z.literal("account"), accountId: uuid }),
  z.object({ kind: z.literal("profile"), challengeId: uuid, expiresAt: schemas.Time, version: z.number().int().positive() }),
]);

type Failure = z.infer<typeof failure>;
export type SignInResult = z.infer<typeof result>;
export const problem = (code: Failure["code"], details?: Pick<Failure, "retryAt" | "attemptsRemaining">): Failure =>
  ({ kind: "problem", code, ...details });

export function throwProblem(failure: Failure): never {
  const { code, retryAt, attemptsRemaining } = failure;
  throw new GameplayProblem(statuses[code], code, {
    ...(retryAt === undefined ? {} : { retryAt }),
    ...(attemptsRemaining === undefined ? {} : { attemptsRemaining }),
  });
}

export class SignInReceipt {
  constructor(
    private operationId: string,
    private route: string,
    private body: object,
    private proofs: SignInProofs,
    private keyVersion: number,
  ) {}

  async read(db: Tx) {
    // Lock the operation before any effect, including a first use with no receipt row.
    await db.execute(sql`select pg_advisory_xact_lock(7390, hashtext(${this.operationId}))`);
    const [row] = await db.select().from(signInReceipts).where(eq(signInReceipts.operationId, this.operationId));
    if (!row) return;
    const digest = this.proofs.receipt(row.macKeyVersion, this.operationId, this.route, this.body);
    requireState(digest && equalProof(row.requestMac, digest), "OPERATION_CONFLICT");
    return result.parse(row.result);
  }

  async save(db: Tx, outcome: SignInResult, now: number) {
    const requestMac = this.proofs.receipt(this.keyVersion, this.operationId, this.route, this.body);
    requireState(requestMac, "SERVICE_UNAVAILABLE", 503);
    await db.insert(signInReceipts).values({
      operationId: this.operationId,
      requestMac,
      macKeyVersion: this.keyVersion,
      result: outcome,
      expiresAt: new Date(now + RECEIPT_MS).toISOString(),
    });
    return outcome;
  }

  async finish(db: Tx, outcome: SignInResult) {
    single(
      await db.update(signInReceipts).set({ result: outcome })
        .where(eq(signInReceipts.operationId, this.operationId))
        .returning({ operationId: signInReceipts.operationId }),
      "SIGN_IN_RECEIPT_WRITE_ROW",
    );
    return outcome;
  }
}
