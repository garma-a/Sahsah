import type { Metadata } from "next";
import InfoShell from "@/components/site/info-shell";
import CheckoutStatus from "@/components/shop/checkout-status";

export const metadata: Metadata = { title: "حالة طلب التوكنز | صحصح", referrer: "no-referrer" };

export default async function CheckoutPage({ searchParams }: PageProps<"/tokens/checkout">) {
  const { order } = await searchParams;
  const orderId = typeof order === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(order) ? order : undefined;
  return <InfoShell page="shop"><CheckoutStatus orderId={orderId} /></InfoShell>;
}
