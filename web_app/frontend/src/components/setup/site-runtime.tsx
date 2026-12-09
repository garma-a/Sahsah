"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import SessionKeeper from "@/components/setup/session-keeper";
import { SiteFullscreen } from "@/components/ui/fullscreen-toggle";

export default function SiteRuntime({ analyticsToken }: { analyticsToken?: string }) {
  const pathname = usePathname();
  // Preview links carry a credential and should never reach the analytics beacon.
  const preview = pathname === "/preview" || pathname.startsWith("/preview/");
  return (
    <>
      <SiteFullscreen room={pathname.startsWith("/room/")} preview={preview} />
      {!preview && <SessionKeeper />}
      {!preview && analyticsToken && (
        <Script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon={JSON.stringify({ token: analyticsToken })} strategy="afterInteractive" />
      )}
    </>
  );
}
