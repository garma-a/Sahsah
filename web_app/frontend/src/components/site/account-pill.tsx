"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Icon from "@/components/brand/icon";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import { signOutOfFirebase } from "@/lib/firebase-session";
import { formatScore } from "@/lib/format";
import { signInHref } from "@/lib/safe-link";
import { useSiteSettings } from "@/lib/use-site-settings";
import { useIdentity, useIdentityApi } from "@/providers/game-store-provider";

export default function AccountPill() {
  const next = usePathname();
  const mode = useSiteSettings()?.identityMode;
  const accountReady = useIdentity((state) => state.accountReady);
  const account = useIdentity((state) => state.account);
  const identity = useIdentityApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  if (mode !== "phone" || !accountReady) return null;
  if (!account) {
    return <Button asChild variant="outline" size="sm" className="border-cream px-3 sm:px-5">
      <Link href={signInHref(next)}>سجّل دخول</Link>
    </Button>;
  }

  async function signOut() {
    setError(false);
    setBusy(true);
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
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <bdi className="max-w-44 truncate rounded-pill border-[3px] border-cream bg-navy px-3 py-1.5 font-extrabold text-cream" title={account.displayName}>{account.displayName}</bdi>
      {/* An API deployed before this field existed omits it; show no count rather than a wrong one. */}
      {typeof account.tokenBalance === "number" && <TokenChip balance={account.tokenBalance} />}
      <Button variant="outline" size="sm" className="border-cream px-3 sm:px-5" onClick={signOut} disabled={busy}>
        {busy ? "ثانية…" : "اخرج من الحساب"}
      </Button>
      {error && <ErrorBanner>مقدرناش نخرجك من الحساب. جرّب تاني.</ErrorBanner>}
    </div>
  );
}

function TokenChip({ balance }: { balance: number }) {
  const label = `معاك ${formatScore(balance)} توكن. كل لعبة بتبدأها بتاخد توكن واحد.`;
  return (
    <span title={label} className="inline-flex items-center gap-1.5 rounded-pill border-[3px] border-cream bg-navy px-3 py-1.5 font-extrabold text-cream tabular-nums">
      <Icon name="tokens" className="size-5" />
      <span aria-hidden="true">{formatScore(balance)}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
