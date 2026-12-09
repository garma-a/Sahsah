import { createHmac } from "node:crypto";
import { z } from "zod";
import { uuid } from "../contract.js";
import { canonical, equalProof } from "../platform/proof.js";
import type { SignInConfig } from "./config.js";
import { codeRequestProblem } from "./phone.js";

export const SIGN_IN_PURPOSE = "sign_in";
export const CODE_LENGTH = 6;
export const CODE_MS = 5 * 60_000;
export const RESEND_MS = 60_000;
export const OTP_ATTEMPTS = 5;
export const PHONE_DAILY_LIMIT = 5;
export const CLIENT_HOURLY_LIMIT = 10;
export const TICKET_MS = 15 * 60_000;
export const DAY_MS = 86_400_000;
export const RETENTION_MS = 30 * DAY_MS;
export const RECEIPT_MS = 7 * DAY_MS;

const ticketPayload = z.tuple([uuid, z.string(), z.number().int()]);
type TicketPayload = z.infer<typeof ticketPayload>;

export class SignInProofs {
  constructor(private config: Pick<SignInConfig, "versions"> & { welcomeKey?: Buffer }) {}

  private mac(version: number, purpose: string, input: string) {
    const secret = this.config.versions.get(version);
    return secret && createHmac("sha256", secret)
      .update(`sahsah:v1:${purpose}\0`)
      .update(input)
      .digest();
  }

  code(version: number, challengeId: string, phone: string, code: string) {
    return this.mac(version, SIGN_IN_PURPOSE, JSON.stringify([challengeId, phone, code]));
  }

  receipt(version: number, operationId: string, route: string, body: object) {
    return this.mac(version, "sign_in_receipt", canonical([operationId, route, body]));
  }

  /** Undefined when WELCOME_PHONE_KEY is not configured: welcome grants are off. */
  welcomePhoneFingerprint(phone: string) {
    const secret = this.config.welcomeKey;
    return secret && createHmac("sha256", secret)
      .update("sahsah:v1:welcome_grant_phone\0")
      .update(phone)
      .digest();
  }

  ticket(version: number, challengeId: string, phone: string, expiresAt: number) {
    const body = Buffer.from(JSON.stringify([challengeId, phone, expiresAt] satisfies TicketPayload)).toString("base64url");
    const payload = `${version}.${body}`;
    const signed = this.mac(version, "sign_up_ticket", payload);
    return signed && `${payload}.${signed.toString("base64url")}`;
  }

  readTicket(ticket: string, now: number) {
    const parts = /^([1-9][0-9]{0,4})\.([A-Za-z0-9_-]{1,200})\.([A-Za-z0-9_-]{43})$/.exec(ticket);
    if (!parts) return;
    const [, version, encoded, signature] = parts;
    const mac = this.mac(Number(version), "sign_up_ticket", `${version}.${encoded}`);
    if (!mac) return;
    const provided = Buffer.from(signature!, "base64url");
    if (provided.toString("base64url") !== signature || !equalProof(provided, mac)) return;
    try {
      const parsed = ticketPayload.safeParse(JSON.parse(Buffer.from(encoded!, "base64url").toString("utf8")));
      if (!parsed.success) return;
      const [challengeId, phone, expiresAt] = parsed.data;
      if (expiresAt > now && codeRequestProblem({ phone }) === undefined)
        return { challengeId, phone, expiresAt };
    } catch {
      return;
    }
  }
}
