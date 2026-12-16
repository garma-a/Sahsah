import Link from "next/link";
import { BulbFrame } from "@/components/brand/bulbs";
import Logo from "@/components/brand/logo";

export default function MarqueeHeader({
  actions, controls, linkHome = true,
}: {
  actions?: React.ReactNode;
  controls?: React.ReactNode;
  linkHome?: boolean;
}) {
  const logo = <Logo className="w-14 max-sm:w-10 short:w-10" />;
  return (
    <header className="marquee-header relative z-10 mb-4 shrink-0 rounded-panel border-[3px] border-navy bg-red-dark shadow-chip short:mb-1.5">
      <BulbFrame />
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 rounded-[.65rem] bg-red px-1.5 text-cream sm:gap-2 sm:px-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2 short:gap-1">{actions}</div>
        {linkHome ? (
          <Link href="/" aria-label="صحصح، الصفحة الرئيسية" className="grid min-h-11 place-items-center rounded-lg">{logo}</Link>
        ) : logo}
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2 short:gap-1">{controls}</div>
      </div>
    </header>
  );
}
