import type { Metadata } from "next";
import Link from "next/link";
import InfoShell from "@/components/site/info-shell";
import Button from "@/components/ui/button";
import StatusCard from "@/components/ui/status-card";

export const metadata: Metadata = {
  title: { absolute: "الصفحة مش موجودة | صحصح" },
};

export default function NotFound() {
  return (
    <InfoShell>
      <p className="mb-3 text-center font-heading text-7xl leading-none sm:text-8xl">٤٠٤</p>
      <StatusCard
        className="border-0 p-0 shadow-none"
        title="الصفحة دي مش موجودة"
        text="يمكن الرابط اتغيّر أو اتكتب غلط."
      >
        <Button asChild size="sm">
          <Link href="/">ارجع للرئيسية</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/join">عندك كود غرفة؟</Link>
        </Button>
      </StatusCard>
    </InfoShell>
  );
}
