import { ApiError, type Auth } from "@/lib/api/client";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const sessionHint = "sahsah.firebase-session";
const sessionEvent = "sahsah:firebase-session";

function rememberSession() {
  try {
    localStorage.setItem(sessionHint, "1");
  } catch {
    // Firebase can still keep a session in memory when storage is blocked.
  }
  window.dispatchEvent(new Event(sessionEvent));
}

let sdk: ReturnType<typeof openAuth> | undefined;

async function openAuth() {
  if (!Object.values(config).every(Boolean)) throw new ApiError(503, "SERVICE_UNAVAILABLE");
  const [app, auth] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
  const firebaseApp = app.getApps().find((item) => item.name === "sahsah") ?? app.initializeApp(config, "sahsah");
  return { auth, instance: auth.initializeAuth(firebaseApp, { persistence: auth.browserLocalPersistence }) };
}

function firebase() {
  sdk ??= openAuth().catch((error: unknown) => {
    sdk = undefined;
    throw error;
  });
  return sdk;
}

export function mayHaveFirebaseSession(): boolean {
  if (sdk) return true;
  try {
    return localStorage.getItem(sessionHint) === "1";
  } catch {
    return false;
  }
}

export function onFirebaseSessionAvailable(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === sessionHint && event.newValue) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(sessionEvent, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(sessionEvent, callback);
  };
}

export async function watchFirebaseSession(callback: (signedIn: boolean) => void) {
  const { auth, instance } = await firebase();
  return auth.onIdTokenChanged(instance, (user) => callback(Boolean(user)));
}

export async function exchangeCustomToken(customToken: string) {
  const { auth, instance } = await firebase();
  await auth.signInWithCustomToken(instance, customToken);
  rememberSession();
}

export async function signOutOfFirebase() {
  const { auth, instance } = await firebase();
  await auth.signOut(instance);
  try {
    localStorage.removeItem(sessionHint);
  } catch {
    // Firebase owns the persisted session itself.
  }
}

export function firebaseAccountAuth(accountId?: string): Extract<Auth, { kind: "account" }> {
  return {
    kind: "account",
    async getToken(forceRefresh) {
      const { instance } = await firebase();
      await instance.authStateReady();
      const user = instance.currentUser;
      if (!user) throw new ApiError(401, "UNAUTHENTICATED");
      if (!accountId) return user.getIdToken(forceRefresh);
      // getIdTokenResult obtains a fresh-enough ID token via getIdToken and exposes its claims.
      const result = await user.getIdTokenResult(forceRefresh);
      if (result.claims.account_id !== accountId || instance.currentUser !== user) {
        throw new ApiError(401, "UNAUTHENTICATED");
      }
      return result.token;
    },
  };
}
