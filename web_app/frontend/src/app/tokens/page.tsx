import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import InfoShell from "@/components/site/info-shell";
import ShopView from "@/components/shop/shop-view";
import Button from "@/components/ui/button";
import StatusCard from "@/components/ui/status-card";
import { fetchShopPricing } from "@/lib/api/public";

export const metadata: Metadata = { title: "اشتري توكنز | صحصح" };

export default async function TokensPage() {
  // Rendered per request: prices live in the API and staff can change them at any time.
  await connection();
  const result = await fetchShopPricing();
  return (
    <InfoShell page="shop">
      {result.status === "ok" ? (
        <ShopView pricing={result.pricing} />
      ) : (
        <StatusCard title="الأسعار مش متاحة دلوقتي" text="حصلت مشكلة وإحنا بنحمّل الأسعار. جرّب تاني بعد شوية.">
          <Button asChild variant="dark" size="sm">
            <Link href="/">الصفحة الرئيسية</Link>
          </Button>
        </StatusCard>
      )}
    </InfoShell>
  );
}
