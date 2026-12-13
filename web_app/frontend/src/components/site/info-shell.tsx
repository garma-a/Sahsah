import Link from "next/link";
import Backdrop from "@/components/brand/backdrop";
import Logo from "@/components/brand/logo";
import Ticker from "@/components/home/ticker";
import AnnouncementBanner from "@/components/site/announcement-banner";
import AccountPill from "@/components/site/account-pill";
import SiteFooter from "@/components/site/site-footer";
import Button from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function InfoShell({ children, page = "info" }: { children: React.ReactNode; page?: "info" | "contact" | "shop" | "account" }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <Backdrop page={page === "account" ? "info" : page} />
      <AnnouncementBanner />
      <Ticker />
      <header className="border-b-[5px] border-cyan bg-navy px-4 py-3 sm:px-8">
        <nav aria-label="التنقل الرئيسي" className="mx-auto grid max-w-[1280px] grid-cols-[auto_1fr] items-center gap-2 sm:grid-cols-[1fr_auto_1fr] sm:gap-4">
          <Button asChild variant="yellow" size="sm" className="col-start-1 row-start-2 justify-self-start border-cream px-3 sm:row-start-1 sm:px-5">
            <Link href="/">الرئيسية</Link>
          </Button>
          <Link href="/" aria-label="صحصح، الصفحة الرئيسية" className="relative isolate col-span-2 row-start-1 justify-self-center rounded-panel before:pointer-events-none before:absolute before:-inset-x-10 before:-inset-y-3 before:-z-10 before:bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--color-cream)_24%,transparent),transparent_70%)] sm:col-span-1 sm:col-start-2">
            <Logo eager className="w-14 sm:w-20" />
          </Link>
          <div className="col-start-2 row-start-2 flex flex-wrap justify-end gap-2 sm:col-start-3 sm:row-start-1">
            <AccountPill />
            <Button asChild variant="yellow" size="sm" className="border-cream px-3 sm:px-5">
              <Link href="/tokens" aria-current={page === "shop" ? "page" : undefined}>توكنز</Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="border-cream px-3 sm:px-5">
              <Link href="/settings">الإعدادات</Link>
            </Button>
            <Button asChild variant="cyan" size="sm" className="border-cream px-3 sm:px-5">
              <Link href="/contact" aria-current={page === "contact" ? "page" : undefined}>تواصل معانا</Link>
            </Button>
          </div>
        </nav>
      </header>
      <main id="main" className={cn("mx-auto w-full flex-1 px-3 py-8 sm:px-6 sm:py-12", page === "info" ? "max-w-4xl" : "max-w-[1328px]")}>
        {page !== "info" ? children : <div className="card-sa7 p-5 sm:p-10">{children}</div>}
      </main>
      <SiteFooter />
    </div>
  );
}
