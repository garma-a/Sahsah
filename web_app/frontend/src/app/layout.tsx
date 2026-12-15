import type { Metadata, Viewport } from "next";
import { Cairo, Rakkas } from "next/font/google";
import SiteRuntime from "@/components/setup/site-runtime";
import GameStoreProvider from "@/providers/game-store-provider";
import { siteDescription, siteName, siteTitle, siteUrl } from "./site-metadata";
import "./globals.css";

const artwork = Rakkas({ subsets: ["arabic", "latin"], weight: "400", variable: "--font-rakkas", display: "swap" });
const body = Cairo({ subsets: ["arabic", "latin"], weight: ["400", "600", "700", "800"], variable: "--font-cairo", display: "swap" });

const cfAnalyticsToken = process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN?.trim();

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: { default: siteTitle, template: `%s | ${siteName}` },
  description: siteDescription,
  openGraph: {
    type: "website",
    siteName,
    locale: "ar_EG",
    title: siteTitle,
    description: siteDescription,
  },
  twitter: { card: "summary_large_image" },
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
    <html lang="ar" dir="rtl" className={`${artwork.variable} ${body.variable}`}>
      <body>
        <GameStoreProvider>
          <SiteRuntime analyticsToken={cfAnalyticsToken} />
          {children}
        </GameStoreProvider>
      </body>
    </html>
  );
}
