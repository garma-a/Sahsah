"use client";

import { useId, useState, type FormEvent } from "react";
import ProfileAvatar, { profileIcons } from "@/components/brand/profile-avatar";
import SessionDialog from "@/components/setup/session-dialog";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import Input from "@/components/ui/input";
import { updateAccountProfile } from "@/lib/api/endpoints";
import { messageOf } from "@/lib/api/errors";
import type { AvatarKey } from "@/lib/api/types";
import { useIntentKeys } from "@/lib/use-intent-keys";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";
import type { HostIdentity } from "@/stores/identity-store";

export default function AccountControls() {
  const host = useIdentity((s) => s.host);
  const hydrated = useIdentity((s) => s.hydrated);
  const [signIn, setSignIn] = useState(false);
  if (!hydrated) return <p role="status">ثانية…</p>;
  if (host) return <ProfileForm key={host.accountId} host={host} />;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="font-semibold">سجّل دخول عشان تختار اسمك وصورتك.</p>
      <Button variant="dark" size="sm" onClick={() => setSignIn(true)}>العب!</Button>
      <SessionDialog open={signIn} onClose={() => setSignIn(false)} onDone={() => setSignIn(false)} />
    </div>
  );
}

function ProfileForm({ host }: { host: HostIdentity }) {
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
      const result = await updateAccountProfile({ kind: "account", credential: host.credential }, intents.key(signature), body);
      intents.done(signature);
      const current = identity.getState().host;
      if (current?.accountId === host.accountId) identity.getState().setHost({ ...current, ...result });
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
