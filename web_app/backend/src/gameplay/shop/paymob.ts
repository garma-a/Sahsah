import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { log } from "../platform/logging.js";

export const PAYMOB_CALLBACK = "/api/v1/payments/paymob/callback";
export const PAYMOB_RETURN = "/api/v1/payments/paymob/return";
const MAX_RESPONSE_BYTES = 256 * 1024;

function origin(raw: string) {
  const url = URL.parse(raw);
  if (!url || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return;
  if (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    return url.origin;
}

function integration(raw: string | undefined) {
  const n = Number(raw);
  return raw && /^[1-9][0-9]*$/.test(raw) && Number.isSafeInteger(n) ? n : undefined;
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest();
}

export function readPaymobConfig(env: NodeJS.ProcessEnv) {
  const secret = env.PAYMOB_SECRET_KEY;
  const publicKey = env.PAYMOB_PUBLIC_KEY;
  const hmac = env.PAYMOB_HMAC_SECRET;
  const apiKey = env.PAYMOB_API_KEY || undefined;
  if ([secret, publicKey, apiKey, hmac].some((key) => /(?:^|_)(?:sk|pk|api)_live_|^(?:skl|pkl)_/i.test(key ?? "")))
    return { reason: "PAYMOB_LIVE_KEYS_REJECTED" } as const;
  if (!secret || !publicKey || !hmac || !env.PAYMOB_CALLBACK_BASE || !env.PAYMOB_RETURN_BASE || !env.PAYMOB_CARD_INTEGRATION_ID)
    return { reason: "PAYMOB_CONFIG_MISSING" } as const;
  const apiBase = origin(env.PAYMOB_API_BASE || "https://accept.paymob.com");
  const callbackBase = origin(env.PAYMOB_CALLBACK_BASE);
  const returnBase = origin(env.PAYMOB_RETURN_BASE);
  const card = integration(env.PAYMOB_CARD_INTEGRATION_ID);
  const wallet = integration(env.PAYMOB_WALLET_INTEGRATION_ID);
  if (!/^(?:egy_)?sk_test_[\w-]+$/.test(secret) || !/^(?:egy_)?pk_test_[\w-]+$/.test(publicKey) ||
      !/^\S+$/.test(hmac) || (apiKey && !/^\S+$/.test(apiKey)) ||
      !apiBase || !callbackBase || !returnBase || !card || card === wallet ||
      (env.PAYMOB_WALLET_INTEGRATION_ID && !wallet))
    return { reason: "PAYMOB_CONFIG_INVALID" } as const;
  if (callbackBase.startsWith("http:") && !apiKey) return { reason: "PAYMOB_INQUIRY_KEY_REQUIRED_LOCALLY" } as const;
  return { config: {
    secret, publicKey, hmac, apiKey, apiBase, callbackBase, returnBase,
    integrations: wallet ? [card, wallet] : [card],
    namespace: sha256(`${apiBase}\0${publicKey}`).toString("hex"),
    configurationKey: sha256(JSON.stringify([card, wallet, publicKey])).toString("hex"),
    encryptionKey: createHmac("sha256", secret).update("sahsah:paymob:checkout:v1").digest(),
  } };
}

const positiveId = z.union([z.number().int().positive(), z.string().regex(/^[1-9]\d{0,18}$/)]).transform(String);
const intentionResponse = z.object({
  id: z.string().regex(/^[\w-]{1,160}$/),
  intention_order_id: positiveId,
  client_secret: z.string().min(1).max(2048),
});
const tokenResponse = z.object({ token: z.string().min(1).max(8192) });

const orderRef = z.object({ id: positiveId, merchant_order_id: z.string().nullish() });

// These are Paymob's signed financial fields. Inquiry may also attest reversal details.
const transaction = z.object({
  id: positiveId,
  order: z.union([orderRef, positiveId.transform((id) => ({ id, merchant_order_id: undefined }))]),
  integration_id: positiveId,
  amount_cents: z.union([z.number().int().nonnegative(), z.string().regex(/^\d{1,18}$/)]).transform((n) => BigInt(n).toString()),
  currency: z.string().regex(/^[A-Z]{3}$/),
  pending: z.boolean(),
  success: z.boolean(),
  error_occured: z.boolean(),
  is_standalone_payment: z.boolean(),
  is_auth: z.boolean(),
  is_capture: z.boolean(),
  is_voided: z.boolean(),
  is_refunded: z.boolean(),
  has_parent_transaction: z.boolean(),
  parent_transaction: positiveId.nullish(),
  is_refund: z.boolean().optional(),
  is_void: z.boolean().optional(),
  refunded_amount_cents: z.number().int().nonnegative().optional(),
});
export type PaymobTransaction = z.output<typeof transaction>;

const signedFields = [
  "amount_cents", "created_at", "currency", "error_occured", "has_parent_transaction",
  "id", "integration_id", "is_3d_secure", "is_auth", "is_capture", "is_refunded",
  "is_standalone_payment", "is_voided", "order.id", "owner", "pending",
  "source_data.pan", "source_data.sub_type", "source_data.type", "success",
] as const;


function field(obj: unknown, key: string): unknown {
  return obj !== null && typeof obj === "object" && Object.hasOwn(obj, key)
    ? (obj as Record<string, unknown>)[key] : undefined;
}

function signedValues(obj: unknown, redirect: boolean) {
  return signedFields.map((key) => {
    if (redirect) return key === "order.id" ? field(obj, "order_id") ?? field(obj, "order") : field(obj, key);
    const [outer, inner] = key.split(".");
    const value = field(obj, outer!);
    return inner ? field(value, inner) : value;
  });
}

function verify(secret: string, hmac: unknown, values: unknown[]) {
  if (typeof hmac !== "string" || !/^[\da-f]{128}$/i.test(hmac) ||
      values.some((v) => v !== null && !["number", "boolean", "string"].includes(typeof v))) return false;
  const supplied = Buffer.from(hmac, "hex");
  // Paymob integrations can emit null source fields for failed/wallet payments.
  return [String, (v: unknown) => v === null ? "" : String(v)].some((encode) =>
    timingSafeEqual(supplied, createHmac("sha512", secret).update(values.map(encode).join("")).digest()));
}

@Injectable()
export class Paymob {
  readonly config;

  constructor() {
    const parsed = readPaymobConfig(process.env);
    this.config = parsed.config;
    if (parsed.reason) log.warn("shop.paymob.config", { code: parsed.reason });
  }

  private async post(path: string, body: object, authorization?: string) {
    const res = await fetch(this.config!.apiBase + path, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", ...(authorization ? { Authorization: authorization } : {}) },
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      throw new Error("PAYMOB_HTTP_ERROR");
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    for await (const chunk of res.body) {
      length += chunk.byteLength;
      if (length > MAX_RESPONSE_BYTES) throw new Error("PAYMOB_RESPONSE_TOO_LARGE");
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  }

  async create(order: { id: string; amount: number }, attempt: string, buyer: { phone: string; name: string }) {
    const c = this.config!;
    const [first, ...rest] = buyer.name.trim().split(/\s+/);
    return intentionResponse.parse(await this.post("/v1/intention/", {
      amount: order.amount, currency: "EGP", payment_methods: c.integrations,
      special_reference: attempt,
      ...(URL.parse(c.callbackBase)?.protocol === "https:" ? { notification_url: c.callbackBase + PAYMOB_CALLBACK } : {}),
      redirection_url: `${c.callbackBase}${PAYMOB_RETURN}/${order.id}`,
      billing_data: {
        first_name: (first || "NA").slice(0, 50), last_name: (rest.join(" ") || "NA").slice(0, 50),
        phone_number: buyer.phone, email: "test@test.com",
      },
    }, `Token ${c.secret}`));
  }

  async inquire(reference: string, providerOrder?: string) {
    const auth = tokenResponse.parse(await this.post("/api/auth/tokens", { api_key: this.config!.apiKey }));
    return transaction.parse(await this.post("/api/ecommerce/orders/transaction_inquiry", {
      auth_token: auth.token, ...(providerOrder ? { order_id: providerOrder } : { merchant_order_id: reference }),
    }, `Bearer ${auth.token}`));
  }

  callback(body: unknown, hmac: unknown) {
    if (!this.config || field(body, "type") !== "TRANSACTION") return;
    const raw = field(body, "obj");
    const values = signedValues(raw, false);
    if (!verify(this.config.hmac, hmac, values)) return;
    const parsed = transaction.omit({ parent_transaction: true, is_refund: true, is_void: true, refunded_amount_cents: true }).safeParse(raw);
    if (parsed.success) return { transaction: parsed.data, fingerprint: sha256(String(hmac).toLowerCase()) };
  }

  signedReturn(query: Record<string, unknown>) {
    if (!this.config) return false;
    return verify(this.config.hmac, query.hmac, signedValues(query, true));
  }

  seal(attemptId: string, clientSecret: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.config!.encryptionKey, iv);
    cipher.setAAD(Buffer.from(attemptId));
    const encrypted = Buffer.concat([cipher.update(clientSecret), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  }

  checkoutUrl(attempt: { id: string; providerNamespace: string; checkoutCredentialsCiphertext: Buffer | null; encryptionKeyVersion: number | null }) {
    const c = this.config;
    const data = attempt.checkoutCredentialsCiphertext;
    if (!c || c.namespace !== attempt.providerNamespace || !data || attempt.encryptionKeyVersion !== 1) return;
    try {
      const cipher = createDecipheriv("aes-256-gcm", c.encryptionKey, data.subarray(0, 12));
      cipher.setAAD(Buffer.from(attempt.id));
      cipher.setAuthTag(data.subarray(12, 28));
      const secret = Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
      return `https://eg.checkout.paymob.com/?${new URLSearchParams({ publicKey: c.publicKey, clientSecret: secret })}`;
    } catch {
      log.warn("shop.paymob.checkout", { code: "PAYMOB_CHECKOUT_DECRYPT_FAILED" });
    }
  }
}
