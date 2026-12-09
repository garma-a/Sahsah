import { randomUUID } from "node:crypto";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { log } from "../platform/logging.js";
import { requireState } from "../platform/problem.js";

export const WELCOME_PHONE_FINGERPRINT_KEY_VERSION = 1;

function valid(condition: unknown, name: string): asserts condition {
  requireState(condition, `INVALID_SIGN_IN_CONFIGURATION:${name}`, 500);
}

function setting(env: NodeJS.ProcessEnv, name: string, pattern: RegExp, fallback?: string) {
  const value = env[name] ?? fallback;
  valid(value && pattern.test(value), name);
  return value;
}

function decode(value: string, name: string) {
  const bytes = Buffer.from(value, "base64");
  valid(bytes.length && bytes.toString("base64") === value, name);
  return bytes;
}

export function configureSignIn(env: NodeJS.ProcessEnv) {
  const projectId = setting(env, "GAMEPLAY_IDENTITY_AUDIENCE", /^[a-z0-9-]+$/);
  valid(env.GAMEPLAY_IDENTITY_ISSUER === `https://securetoken.google.com/${projectId}`, "GAMEPLAY_IDENTITY_ISSUER");
  const graphVersion = setting(env, "WHATSAPP_GRAPH_VERSION", /^v[1-9][0-9]*\.[0-9]+$/);
  const phoneNumberId = setting(env, "WHATSAPP_PHONE_NUMBER_ID", /^[0-9]+$/);
  const accessToken = setting(env, "WHATSAPP_ACCESS_TOKEN", /^\S+$/);
  const templateName = setting(env, "WHATSAPP_OTP_TEMPLATE_NAME", /^[a-z0-9_]+$/);
  const templateLanguage = setting(env, "WHATSAPP_OTP_TEMPLATE_LANGUAGE", /^[a-z]{2,3}(?:_[A-Z]{2})?$/, "ar");
  const dailyCap = Number(setting(env, "WHATSAPP_OTP_DAILY_CAP", /^[1-9][0-9]*$/, "50"));
  valid(Number.isSafeInteger(dailyCap), "WHATSAPP_OTP_DAILY_CAP");

  const versions = new Map<number, Buffer>();
  for (const pair of setting(env, "OTP_MAC_KEYS", /^\S+$/).split(",")) {
    const match = /^([1-9][0-9]*):(.+)$/.exec(pair);
    valid(match, "OTP_MAC_KEYS");
    const version = Number(match[1]);
    const key = decode(match[2]!, "OTP_MAC_KEYS");
    valid(version <= 32767 && key.length >= 32 && !versions.has(version), "OTP_MAC_KEYS");
    versions.set(version, key);
  }
  const keyVersion = Number(setting(env, "OTP_MAC_KEY_VERSION", /^[1-9][0-9]*$/));
  valid(versions.has(keyVersion), "OTP_MAC_KEY_VERSION");

  // Welcome fingerprints must outlive the sign-in keyring, so they have their own secret. Without it
  // sign-in still works and welcome grants stay off.
  let welcomeKey: Buffer | undefined;
  if (env.WELCOME_PHONE_KEY) {
    welcomeKey = decode(env.WELCOME_PHONE_KEY, "WELCOME_PHONE_KEY");
    valid(welcomeKey.length >= 32 && ![...versions.values()].some((key) => key.equals(welcomeKey!)), "WELCOME_PHONE_KEY");
  } else log.warn("sign-in.config", { code: "WELCOME_GRANTS_DISABLED" });

  const encoded = setting(env, "FIREBASE_SERVICE_ACCOUNT_JSON", /^\S+$/);
  const decoded = decode(encoded, "FIREBASE_SERVICE_ACCOUNT_JSON").toString("utf8");
  const credential = (() => {
    try { return cert(JSON.parse(decoded)); }
    catch { valid(false, "FIREBASE_SERVICE_ACCOUNT_JSON"); }
  })();
  // The service account may belong to a different project when granted access to this one.
  const app = initializeApp({ credential, projectId }, `sahsah-sign-in-${randomUUID()}`);
  return {
    projectId, graphVersion, phoneNumberId, accessToken, templateName, templateLanguage, dailyCap,
    versions, keyVersion, welcomeKey,
    auth: getAuth(app),
    close: () => deleteApp(app),
  };
}

export type SignInConfig = ReturnType<typeof configureSignIn>;
