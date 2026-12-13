import type { Metadata } from "next";
import InfoShell from "@/components/site/info-shell";
import AccountControls from "@/components/account/account-controls";
import SoundControls from "./sound-controls";

export const metadata: Metadata = { title: "الإعدادات | صحصح" };

export default function SettingsPage() {
  return (
    <InfoShell>
      <h1 className="mb-6 font-heading text-5xl leading-tight">الإعدادات</h1>
      <section aria-labelledby="account-title" className="mb-8 space-y-4">
        <h2 id="account-title" className="font-heading text-3xl leading-tight">الحساب</h2>
        <AccountControls />
      </section>
      <section aria-labelledby="sound-title" className="max-w-lg space-y-5 border-t-[3px] border-navy pt-5">
        <div>
          <h2 id="sound-title" className="font-heading text-3xl leading-tight">الصوت</h2>
          <p className="mt-2 font-semibold">مؤثرات اللعبة بتشتغل على شاشة المضيف أثناء اللعب.</p>
        </div>
        <SoundControls />
      </section>
    </InfoShell>
  );
}
