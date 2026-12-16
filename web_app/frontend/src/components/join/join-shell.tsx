import Link from "next/link";
import Backdrop from "@/components/brand/backdrop";
import Logo from "@/components/brand/logo";
import Ticker from "@/components/home/ticker";

/** Both steps share the same portrait layout. */
export default function JoinShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh">
      <Backdrop page="join" />
      <Ticker />
      <div className="mx-auto max-w-[420px] pb-12">
        <header className="grid h-56 short:h-24 place-items-center rounded-b-[50%_44px] bg-navy bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--color-cream)_25%,transparent),transparent_65%)] pb-8 short:pb-6">
          <Link href="/" aria-label="صحصح، الصفحة الرئيسية" className="rounded-panel">
            <Logo eager className="w-[120px] short:w-14" />
          </Link>
        </header>
        <main className="card-sa7 relative -mt-7 mx-3.5 px-3 pb-7 pt-5 min-[375px]:mx-[18px] min-[375px]:px-[18px]">
          {children}
        </main>
      </div>
    </div>
  );
}
