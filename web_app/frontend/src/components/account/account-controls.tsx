"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useId, useRef, useState, type FormEvent } from "react";
import ProfileAvatar, { profileIcons } from "@/components/brand/profile-avatar";
import SessionDialog from "@/components/setup/session-dialog";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import Input from "@/components/ui/input";
import { updateAccountProfile } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import type { AvatarKey } from "@/lib/api/types";
import { signOutOfFirebase } from "@/lib/firebase-session";
import { accountAuth, usePlayerIdentity } from "@/lib/player-identity";
import { signInHref } from "@/lib/safe-link";
import { useIntentKeys } from "@/lib/use-intent-keys";
import { loadSiteSettings, useSiteSettingsState } from "@/lib/use-site-settings";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import type { AccountSummary, HostIdentity } from "@/stores/identity-store";

export default function AccountControls() {
  const next = usePathname();
  const host = usePlayerIdentity();
  const site = useSiteSettingsState();
  const mode = site.status === "ready" ? site.settings.identityMode : undefined;
  const hydrated = useIdentity((s) => s.hydrated);
  const accountReady = useIdentity((s) => s.accountReady);
  const [signIn, setSignIn] = useState(false);
  if (site.status === "error") {
    return (
      <div className="space-y-3">
        <ErrorBanner>مقدرناش نحمّل إعدادات تسجيل الدخول</ErrorBanner>
        <Button variant="dark" size="sm" onClick={loadSiteSettings}>جرّب تاني</Button>
      </div>
    );
  }
  if (!hydrated || !mode || (mode === "phone" && !accountReady)) return <p role="status">ثانية…</p>;
  if (host) return (
    <Fragment key={host.accountId}>
      <ProfileForm host={host} />
      {mode === "phone" && <SignOut />}
    </Fragment>
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="font-semibold">سجّل دخول عشان تختار اسمك وصورتك.</p>
      {mode === "phone" ? (
        <Button asChild variant="dark" size="sm"><Link href={signInHref(next)}>سجّل دخول</Link></Button>
      ) : (
        <>
          <Button variant="dark" size="sm" onClick={() => setSignIn(true)}>العب!</Button>
          <SessionDialog open={signIn} onClose={() => setSignIn(false)} onDone={() => setSignIn(false)} />
        </>
      )}
    </div>
  );
}

export function SignOut() {
  const identity = useIdentityApi();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const title = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function confirm() {
    setBusy(true);
    setError(false);
    try {
      await signOutOfFirebase();
      identity.setState({ account: null });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" aria-haspopup="dialog" onClick={(event) => {
        event.currentTarget.focus();
        setError(false);
        dialog.current?.showModal();
        cancel.current?.focus();
      }}>اخرج من الحساب</Button>
      <dialog ref={dialog} aria-labelledby={title} onCancel={(event) => { if (busy) event.preventDefault(); }}
        className="card-sa7 m-auto max-h-[90dvh] w-[min(92vw,25rem)] space-y-4 overflow-y-auto p-5 text-navy backdrop:bg-navy/70">
        <h3 id={title} className="font-heading text-2xl">متأكد إنك عايز تخرج؟</h3>
        {error && <ErrorBanner>مقدرناش نخرجك من الحساب. جرّب تاني.</ErrorBanner>}
        <div className="flex flex-wrap gap-3">
          <Button ref={cancel} variant="outline" size="sm" disabled={busy} onClick={() => dialog.current?.close()}>إلغاء</Button>
          <Button size="sm" disabled={busy} onClick={confirm}>{busy ? "ثانية…" : "اخرج من الحساب"}</Button>
        </div>
      </dialog>
    </>
  );
}

function ProfileForm({ host }: { host: AccountSummary | HostIdentity }) {
  const identity = useIdentityApi();
  const intents = useIntentKeys();
  const nameId = useId();
  const avatarId = useId();
  const [name, setName] = useState<string>();
  const [avatar, setAvatar] = useState<AvatarKey | null>();
  const [status, setStatus] = useState<"saving" | "saved" | "idle">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const shownName = name ?? host.displayName;
  const shownAvatar = avatar === undefined ? host.avatarKey ?? null : avatar;
  const saving = status === "saving";

  async function save(event: FormEvent) {
    event.preventDefault();
    const displayName = shownName.trim();
    if (!displayName || saving) return;
    const body = { displayName, avatarKey: shownAvatar };
    const signature = JSON.stringify([host.accountId, body]);
    setStatus("saving");
    setProblem(null);
    try {
      const result = await updateAccountProfile(accountAuth(host), intents.key(signature), body);
      intents.done(signature);
      const current = identity.getState();
      if ("credential" in host) {
        if (current.host?.accountId === host.accountId) current.setHost({ ...current.host, ...result });
      } else if (current.account?.accountId === host.accountId) {
        identity.setState({ account: { ...current.account, ...result } });
      }
      setName(undefined);
      setAvatar(undefined);
      setStatus("saved");
    } catch (cause) {
      setProblem(messageOf(cause));
      setStatus("idle");
    }
  }

  return (
    <form className="max-w-lg space-y-4" onSubmit={save}>
      <div className="space-y-1.5">
        <label htmlFor={nameId} className="block font-bold">اسمك</label>
        <div className="flex items-center gap-3">
          <ProfileAvatar avatarKey={shownAvatar} className="size-12" />
          <Input id={nameId} autoComplete="nickname" maxLength={80} required disabled={saving}
            value={shownName} onChange={(event) => { setName(event.target.value); setStatus("idle"); setProblem(null); }} />
        </div>
      </div>
      <fieldset disabled={saving}>
        <legend className="mb-2 font-bold">اختار صورتك</legend>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {profileIcons.map(([key, icon]) => (
            <label key={key} className="relative cursor-pointer">
              <input type="radio" name={avatarId} value={key} checked={shownAvatar === key} className="peer sr-only"
                onChange={() => { setAvatar(key); setStatus("idle"); setProblem(null); }} />
              <span className="flex h-full flex-col items-center gap-1 rounded-panel border-[3px] border-navy bg-cream px-1 py-2 text-center text-xs font-extrabold peer-checked:bg-yellow peer-checked:shadow-chip peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-navy">
                <ProfileAvatar avatarKey={key} className="size-10" />
                {icon.label}
              </span>
            </label>
          ))}
        </div>
        {shownAvatar && (
          <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => { setAvatar(null); setStatus("idle"); setProblem(null); }}>
            رجّع الصورة الأصلية
          </Button>
        )}
      </fieldset>
      {problem && <ErrorBanner>{problem}</ErrorBanner>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving || !shownName.trim() || (shownName.trim() === host.displayName && shownAvatar === (host.avatarKey ?? null))}>
          {saving ? "بنحفظ…" : "احفظ"}
        </Button>
        {status === "saved" && <p role="status" className="rounded-pill border-2 border-navy bg-green px-3 py-1 font-bold">اتحفظت التغييرات.</p>}
      </div>
    </form>
  );
}
