"use client";

import { Volume2, VolumeX } from "lucide-react";
import Backdrop from "@/components/brand/backdrop";
import MarqueeHeader from "@/components/brand/marquee-header";
import RoomHelp from "@/components/room/room-help";
import Button from "@/components/ui/button";
import FitBox from "@/components/ui/fit-box";
import FullscreenToggle from "@/components/ui/fullscreen-toggle";
import RotateNotice from "@/components/ui/rotate-notice";
import type { ChannelStatus } from "@/lib/realtime/use-room-channel";
import { useSoundSettings } from "@/lib/sound";
import { cn } from "@/lib/utils";

type RoomShellProps = {
  status?: ChannelStatus;
  /** Right-hand slot of the header (start side in RTL). */
  actions?: React.ReactNode;
  children: React.ReactNode;
  /** The live game supplies its backdrop outside the fitted content. */
  stage?: boolean;
  packPreview?: boolean;
  isHost?: boolean;
  showHelp?: boolean;
  /** Visually hidden page heading, for screens that have no visible one. */
  heading?: string;
};

/**
 * The room frame with the logo, connection status and room actions above the fitted screen.
 */
export default function RoomShell({ status, actions, children, stage, isHost, heading, packPreview, showHelp }: RoomShellProps) {
  return (
    <div className={cn("relative h-dvh overflow-hidden", !stage && "isolate bg-cream")}>
      {!packPreview && <RotateNotice />}
      {!stage && <Backdrop page="lobby" />}
      <div className={cn(
        "mx-auto flex h-dvh max-w-[1280px] flex-col ps-[max(1.25rem,env(safe-area-inset-right))] pe-[max(1.25rem,env(safe-area-inset-left))] pt-3 pb-2 short:max-w-none short:ps-[max(0.75rem,env(safe-area-inset-right))] short:pe-[max(0.75rem,env(safe-area-inset-left))] short:pt-1.5 short:pb-1",
        stage && !packPreview && "2xl:[@media(min-height:561px)]:max-w-[1760px] 2xl:[@media(min-height:901px)]:[--game-poster-max-height:24rem] 2xl:[@media(min-height:901px)]:[--game-question-image-width:min(100%,48rem,70dvh)]",
      )}>
        <MarqueeHeader actions={actions} linkHome={!packPreview} controls={
          <>
            <ConnectionLight status={status} />
            {isHost && <SoundToggle />}
            {showHelp && <RoomHelp />}
            {!packPreview && <FullscreenToggle />}
          </>
        } />
        <main className="relative z-10 flex min-h-0 flex-1 flex-col">
          {heading && (
            <h1 id="page-heading" tabIndex={-1} className="sr-only focus:outline-none">
              {heading}
            </h1>
          )}
          <FitBox innerClassName="px-2 pb-3 short:px-1.5 short:pb-2 short:[&>.card-sa7]:max-w-none">{children}</FitBox>
        </main>
      </div>
    </div>
  );
}

function SoundToggle() {
  const { enabled, toggle } = useSoundSettings();
  const Icon = enabled ? Volume2 : VolumeX;
  return (
    <Button
      variant="outline"
      size="icon"
      className="shrink-0"
      aria-label={enabled ? "اكتم الصوت" : "شغّل الصوت"}
      aria-pressed={!enabled}
      onClick={toggle}
    >
      <Icon aria-hidden className="size-5" strokeWidth={2.4} />
    </Button>
  );
}

function ConnectionLight({ status }: { status?: ChannelStatus }) {
  if (!status || status === "connecting") return null;
  const live = status === "live";
  const label = live ? "متصل" : status === "reconnecting" ? "بنعيد الاتصال…" : null;
  if (!label) return null;
  return (
    <p role="status" className="flex items-center gap-1.5 rounded-pill border-2 border-cream bg-navy px-2 py-1 text-sm font-extrabold text-cream sm:px-3">
      <span aria-hidden className={cn("size-2.5 rounded-full", live ? "bg-green" : "bg-yellow")} />
      <span className={cn(live && "max-sm:sr-only")}>{label}</span>
    </p>
  );
}
