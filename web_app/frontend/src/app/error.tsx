"use client";

import Link from "next/link";
import InfoShell from "@/components/site/info-shell";
import Button from "@/components/ui/button";
import StatusCard from "@/components/ui/status-card";

export default function Error({ retry }: { error: unknown; retry: () => void }) {
  return (
    <InfoShell>
      <StatusCard
        className="border-0 p-0 shadow-none"
        title="حصلت مشكلة"
        text="جرّب تاني، ولو المشكلة فضلت ارجع للرئيسية."
      >
        <Button size="sm" onClick={retry}>حاول تاني</Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/">ارجع للرئيسية</Link>
        </Button>
      </StatusCard>
    </InfoShell>
  );
}
