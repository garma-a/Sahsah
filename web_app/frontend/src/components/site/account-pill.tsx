"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/brand/icon";
import Button from "@/components/ui/button";
import { formatScore } from "@/lib/format";
import { signInHref } from "@/lib/safe-link";
import { useSiteSettings } from "@/lib/use-site-settings";
import { useIdentity } from "@/providers/game-store-provider";

export default function AccountPill() {
  const next = usePathname();
  const mode = useSiteSettings()?.identityMode;
  const accountReady = useIdentity((state) => state.accountReady);
  const account = useIdentity((state) => state.account);

  if (mode !== "phone" || !accountReady) return null;
  if (!account) {
    return <Button asChild variant="outline" size="sm" className="border-cream px-3 sm:px-5">
      <Link href={signInHref(next)}>سجّل دخول</Link>
    </Button>;
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Link href="/settings" className="max-w-44 truncate rounded-pill border-[3px] border-cream bg-navy px-3 py-1.5 font-extrabold text-cream hover:underline" title={account.displayName}>
        <bdi>{account.displayName}</bdi>
      </Link>
      {/* An API deployed before this field existed omits it; show no count rather than a wrong one. */}
      {typeof account.tokenBalance === "number" && <TokenChip balance={account.tokenBalance} />}
    </div>
  );
}

function TokenChip({ balance }: { balance: number }) {
  const label = `معاك ${formatScore(balance)} توكن. كل لعبة بتبدأها بتاخد توكن واحد.`;
  return (
    <Link href="/tokens" title={label} className="inline-flex items-center gap-1.5 rounded-pill border-[3px] border-cream bg-navy px-3 py-1.5 font-extrabold text-cream tabular-nums hover:underline">
      <Icon name="tokens" className="size-5" />
      <span aria-hidden="true">{formatScore(balance)}</span>
      <span className="sr-only">{label}</span>
    </Link>
  );
}
