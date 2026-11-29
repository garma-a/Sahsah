import type { Metadata, Viewport } from "next";
import { Cairo, Rakkas } from "next/font/google";
import Script from "next/script";
import SessionKeeper from "@/components/setup/session-keeper";
import FullscreenToggle from "@/components/ui/fullscreen-toggle";
import GameStoreProvider from "@/providers/game-store-provider";
import "./globals.css";

const heading = Rakkas({ subsets: ["arabic", "latin"], weight: "400", variable: "--font-rakkas", display: "swap" });
const body = Cairo({ subsets: ["arabic", "latin"], weight: ["400", "600", "700", "800"], variable: "--font-cairo", display: "swap" });

const cfAnalyticsToken = process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN?.trim();

export const metadata: Metadata = {
  title: "صحصح | لعبة الأسئلة",
  description: "اختار ٦ فئات من ٦٠٠+ سؤال، وانقسموا فريقين، وصحصحوا.",
};

export const viewport: Viewport = {
  themeColor: "rgb(2 1 30)",
  width: "device-width",
  initialScale: 1,
  // The game is laid out to fill one screen; pinch and double-tap zoom only push controls out of view.
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" className={`${heading.variable} ${body.variable}`}>
      <body>
        <GameStoreProvider>
          <SessionKeeper />
          {children}
          <FullscreenToggle />
        </GameStoreProvider>
        {/* Cloudflare Web Analytics: only when a token is configured at build time. */}
        {cfAnalyticsToken && (
          <Script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon={JSON.stringify({ token: cfAnalyticsToken })} strategy="afterInteractive" />
        )}
      </body>
    </html>
  );
}
