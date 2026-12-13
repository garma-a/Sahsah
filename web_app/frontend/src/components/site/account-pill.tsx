"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/brand/icon";
import ProfileAvatar from "@/components/brand/profile-avatar";
import Button from "@/components/ui/button";
import { formatScore } from "@/lib/format";
import { signInHref } from "@/lib/safe-link";
import { useSiteSettings } from "@/lib/use-site-settings";
import { useIdentity } from "@/providers/game-store-provider";

/** The signed-in player's name, opening their account page; a sign-in button when signed out. */
export default function AccountPill() {
  const next = usePathname();
  const mode = useSiteSettings()?.identityMode;
  const accountReady = useIdentity((state) => state.accountReady);
  const account = useIdentity((state) => state.account);

  // Without an account page to open, Settings (sound, preview profile) stays one tap away.
  const settings = (
    <Button asChild variant="outline" size="icon" className="border-cream">
      <Link href="/settings" aria-label="الإعدادات" aria-current={next === "/settings" ? "page" : undefined}><Icon name="settings" className="size-5" /></Link>
    </Button>
  );
  if (!mode || (mode === "phone" && !accountReady)) return null;
  if (mode !== "phone") return settings;
  if (!account) {
    return <>
      <Button asChild variant="outline" size="sm" className="border-cream px-3 sm:px-5">
        <Link href={signInHref(next)}>سجّل دخول</Link>
      </Button>
      {settings}
    </>;
  }
  return (
    <Link href="/account" aria-current={next === "/account" ? "page" : undefined} title={account.displayName}
      className="inline-flex h-11 min-w-0 max-w-36 items-center sm:max-w-48 gap-1.5 rounded-pill border-[3px] border-cream bg-navy ps-1 pe-3 font-extrabold text-cream hover:underline focus-visible:ring-[6px] focus-visible:ring-yellow aria-[current=page]:bg-cream aria-[current=page]:text-navy">
      <ProfileAvatar avatarKey={account.avatarKey ?? null} className="size-8 rounded-full bg-cream" />
      <span className="sr-only">حسابي: </span>
      <bdi className="truncate">{account.displayName}</bdi>
    </Link>
  );
}

/** One pill for the balance and buying more. Without a known balance it is the plain Tokens link. */
export function TokensPill({ current = false }: { current?: boolean }) {
  const mode = useSiteSettings()?.identityMode;
  const account = useIdentity((state) => state.account);
  const accountReady = useIdentity((state) => state.accountReady);
  // An API deployed before this field existed omits it; show no count rather than a wrong one.
  const balance = mode === "phone" && accountReady && typeof account?.tokenBalance === "number" ? account.tokenBalance : undefined;
  return (
    <Link href="/tokens" aria-current={current ? "page" : undefined}
      title={balance === undefined ? undefined : `معاك ${formatScore(balance)} توكن. كل لعبة بتبدأها بتاخد توكن واحد.`}
      className="inline-flex h-11 items-center gap-1 rounded-pill border-[3px] border-cream bg-yellow p-1 font-extrabold text-navy shadow-chip hover:brightness-95 focus-visible:ring-[6px] focus-visible:ring-yellow">
      {balance !== undefined && (
        <span className="inline-flex h-full items-center gap-1 rounded-pill bg-navy px-2.5 text-cream tabular-nums">
          <Icon name="tokens" className="size-5" />
          <span aria-hidden="true">{formatScore(balance)}</span>
          <span className="sr-only">معاك {formatScore(balance)} توكن.</span>
        </span>
      )}
      <span className="px-2 sm:px-3">{balance === undefined ? "توكنز" : "اشتري"}</span>
    </Link>
  );
}
