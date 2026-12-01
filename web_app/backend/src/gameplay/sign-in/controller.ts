import { Body, Controller, Get, HttpCode, Post, Req, SerializeOptions, StandardSchemaSerializerInterceptor, UseFilters, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { schemas, validator, type Contract } from "../contract.js";
import { GameplayHttpInterceptor } from "../platform/http.js";
import { GameplayIdentity } from "../platform/identity.js";
import { GameplayProblemFilter, requireState } from "../platform/problem.js";
import { SignInService } from "./service.js";

const codeRequest = z.custom<Contract<"SignInCodeRequest">>((value) => {
  const validate = validator("SignInCodeRequest");
  const valid = validate(value);
  requireState(valid || validate.errors?.[0]?.instancePath !== "/phone", "INVALID_PHONE", 400);
  return valid;
}).meta({ id: "SignInCodeRequest" });

@Controller("v1")
@UseFilters(GameplayProblemFilter)
@UseInterceptors(GameplayHttpInterceptor, StandardSchemaSerializerInterceptor)
export class SignInController {
  constructor(private service: SignInService, private identity: GameplayIdentity) {}

  @Post("sign-in/codes")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.SignInCodeSent })
  send(@Req() req: Request, @Body({ schema: codeRequest }) body: Contract<"SignInCodeRequest">) {
    return this.service.send(req, body);
  }

  @Post("sign-in/verifications")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.SignInVerification })
  verify(@Req() req: Request, @Body({ schema: schemas.SignInVerificationRequest }) body: Contract<"SignInVerificationRequest">) {
    return this.service.verify(req, { ...body, challengeId: body.challengeId.toLowerCase() });
  }

  @Post("sign-in/accounts")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.SignInSignedIn })
  signUp(@Req() req: Request, @Body({ schema: schemas.SignUpRequest }) body: Contract<"SignUpRequest">) {
    return this.service.signUp(req, body);
  }

  @Get("me")
  @SerializeOptions({ schema: schemas.SignedInAccount })
  async me(@Req() req: Request) {
    const actor = await this.identity.actor(req);
    requireState(actor.account, "UNAUTHENTICATED", 401);
    return this.service.me(actor.account.accountId);
  }
}
