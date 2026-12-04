import type { Metadata } from "next";
import { PackPreview, PackPreviewFrame } from "@/components/preview/pack-preview";

export const metadata: Metadata = {
  title: "معاينة الباقة | صحصح",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({ searchParams }: PageProps<"/preview">) {
  const { frame } = await searchParams;
  if (frame === "phone" || frame === "desktop") return <PackPreviewFrame />;
  return <PackPreview />;
}
