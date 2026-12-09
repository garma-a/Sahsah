"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import SessionKeeper from "@/components/setup/session-keeper";
import FullscreenToggle from "@/components/ui/fullscreen-toggle";

export default function SiteRuntime({ analyticsToken }: { analyticsToken?: string }) {
  const pathname = usePathname();
  // Preview links carry a credential and should never reach the analytics beacon.
  if (pathname === "/preview" || pathname.startsWith("/preview/")) return null;
  return (
    <>
      <SessionKeeper />
      <FullscreenToggle room={pathname.startsWith("/room/")} />
      {analyticsToken && (
        <Script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon={JSON.stringify({ token: analyticsToken })} strategy="afterInteractive" />
      )}
    </>
  );
}
