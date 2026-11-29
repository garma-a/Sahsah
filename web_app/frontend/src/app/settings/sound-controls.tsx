"use client";

import Button from "@/components/ui/button";
import { formatDigits } from "@/lib/format";
import { playSound, useSoundSettings } from "@/lib/sound";
import { cn } from "@/lib/utils";

export default function SoundControls() {
  const { enabled, volume, toggle, setVolume } = useSoundSettings();
  const volumeText = `${formatDigits(volume)}٪`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="sound-enabled" className="cursor-pointer font-extrabold">مؤثرات اللعبة</label>
        <button
          id="sound-enabled"
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={toggle}
          className={cn("flex h-11 w-[4.5rem] shrink-0 cursor-pointer items-center rounded-pill border-[3px] border-navy p-1 shadow-chip", enabled ? "justify-end bg-cyan" : "justify-start bg-cream")}
        >
          <span aria-hidden className="size-7 rounded-full border-[3px] border-navy bg-white" />
        </button>
      </div>
      <div>
        <div className="flex items-center justify-between gap-3 font-extrabold">
          <label htmlFor="sound-volume">مستوى الصوت</label>
          <bdi aria-hidden>{volumeText}</bdi>
        </div>
        <input
          id="sound-volume"
          type="range"
          min={0}
          max={100}
          value={volume}
          aria-valuetext={volumeText}
          onChange={(event) => setVolume(event.currentTarget.valueAsNumber)}
          className="block h-11 w-full cursor-pointer rounded-pill accent-navy"
        />
      </div>
      <Button variant="yellow" size="sm" disabled={!enabled || volume === 0} onClick={() => playSound("correct")}>
        جرّب الصوت
      </Button>
    </div>
  );
}
