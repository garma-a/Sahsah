import {
  Body, Controller, Get, Patch, Query, Req, SerializeOptions, StandardSchemaSerializerInterceptor, UseFilters, UseInterceptors,
} from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import type { Request } from "express";
import { accountProfileActions, accounts } from "../../database/schema/identity.js";
import { output, schemas, type Contract } from "../contract.js";
import { GameplayIdentity } from "../platform/identity.js";
import { GameplayHttpInterceptor } from "../platform/http.js";
import { RoomReceipts } from "../platform/receipts.js";
import { GameplayProblemFilter, requireState } from "../platform/problem.js";
import { GameplayTransactions } from "../platform/transaction.js";
import { digest, equalProof } from "../platform/proof.js";
import { single } from "../platform/invariant.js";
import { AccountHistory } from "./history.js";

@Controller("v1/accounts")
@UseFilters(GameplayProblemFilter)
@UseInterceptors(GameplayHttpInterceptor, StandardSchemaSerializerInterceptor)
export class AccountProfileController {
  constructor(
    private readonly identity: GameplayIdentity,
    private readonly receipts: RoomReceipts,
    private readonly transactions: GameplayTransactions,
    private readonly historyReader: AccountHistory,
  ) {}

  /** The signed-in account's own games, newest first, with totals and packs played on the first page. */
  @Get("me/history")
  @SerializeOptions({ schema: schemas.AccountHistory })
  async history(@Req() req: Request, @Query() query: Record<string, unknown>) {
    const actor = await this.identity.actor(req);
    requireState(actor.account, "UNAUTHENTICATED", 401);
    return this.historyReader.history(actor.account.accountId, query);
  }

  @Patch("me")
  @SerializeOptions({ schema: schemas.AccountProfile })
  async update(@Req() req: Request, @Body({ schema: schemas.UpdateAccountProfile }) body: Contract<"UpdateAccountProfile">) {
    const actor = await this.identity.actor(req);
    const operationId = this.receipts.operation(req);
    return this.transactions.transaction(async (db) => {
      // The account lock orders concurrent profile edits and retries for the same account.
      const account = await this.identity.activeAccount(db, actor);
      requireState(account, "UNAUTHENTICATED", 401);
      const hash = digest("updateAccountProfile", account.id, body);
      const [prior] = await db.select().from(accountProfileActions).where(and(
        eq(accountProfileActions.accountId, account.id),
        eq(accountProfileActions.operationId, operationId),
      ));
      if (prior) {
        requireState(equalProof(prior.requestDigest, hash), "OPERATION_CONFLICT");
        return output("AccountProfile", { displayName: prior.displayName, avatarKey: prior.avatarKey });
      }
      const profile = single(await db.update(accounts).set(body).where(eq(accounts.id, account.id))
        .returning({ displayName: accounts.displayName, avatarKey: accounts.avatarKey }), "ACCOUNT_PROFILE_WRITE_ROW");
      const result = output("AccountProfile", profile);
      await db.insert(accountProfileActions).values({
        accountId: account.id,
        operationId,
        requestDigest: hash,
        expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
        ...result,
      });
      return result;
    });
  }
}
