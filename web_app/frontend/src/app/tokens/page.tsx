import type { Metadata } from "next";
import Link from "next/link";
import InfoShell from "@/components/site/info-shell";
import ShopView from "@/components/shop/shop-view";
import Button from "@/components/ui/button";
import StatusCard from "@/components/ui/status-card";
import { fetchShopPricing } from "@/lib/api/public";

export const metadata: Metadata = { title: "اشتري توكنز | صحصح" };

export default async function TokensPage({ searchParams }: PageProps<"/tokens">) {
  // Rendered per request: prices live in the API and staff can change them at any time.
  const [result, query] = await Promise.all([fetchShopPricing(), searchParams]);
  const code = typeof query.code === "string" ? query.code.trim().toUpperCase() : "";
  const quantity = typeof query.quantity === "string" && /^\d{1,2}$/.test(query.quantity) ? Number(query.quantity) : undefined;
  return (
    <InfoShell page="shop">
      {result.status === "ok" ? (
        <ShopView
          key={`${code}:${quantity}`}
          pricing={result.pricing}
          initialCode={code}
          initialQuantity={quantity !== undefined && quantity >= result.pricing.minQuantity && quantity <= result.pricing.maxQuantity ? quantity : undefined}
        />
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
