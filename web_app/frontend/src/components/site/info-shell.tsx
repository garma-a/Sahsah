import Link from "next/link";
import Backdrop from "@/components/brand/backdrop";
import Logo from "@/components/brand/logo";
import Ticker from "@/components/home/ticker";
import AnnouncementBanner from "@/components/site/announcement-banner";
import SiteFooter from "@/components/site/site-footer";
import Button from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function InfoShell({ children, page = "info" }: { children: React.ReactNode; page?: "info" | "contact" }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <Backdrop page={page} />
      <AnnouncementBanner />
      <Ticker />
      <header className="border-b-[5px] border-cyan bg-navy px-4 py-3 sm:px-8">
        <nav aria-label="التنقل الرئيسي" className="mx-auto grid max-w-[1280px] grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          <Button asChild variant="yellow" size="sm" className="justify-self-start border-cream px-3 sm:px-5">
            <Link href="/">الرئيسية</Link>
          </Button>
          <Link href="/" aria-label="صحصح، الصفحة الرئيسية" className="relative isolate rounded-panel before:pointer-events-none before:absolute before:-inset-x-10 before:-inset-y-3 before:-z-10 before:bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--color-cream)_24%,transparent),transparent_70%)]">
            <Logo eager className="w-14 sm:w-20" />
          </Link>
          <Button asChild variant="cyan" size="sm" className="justify-self-end border-cream px-3 sm:px-5">
            <Link href="/contact" aria-current={page === "contact" ? "page" : undefined}>تواصل معانا</Link>
          </Button>
        </nav>
      </header>
      <main id="main" className={cn("mx-auto w-full flex-1 px-3 py-8 sm:px-6 sm:py-12", page === "contact" ? "max-w-[1328px]" : "max-w-4xl")}>
        {page === "contact" ? children : <div className="card-sa7 p-5 sm:p-10">{children}</div>}
      </main>
      <SiteFooter />
    </div>
  );
}
