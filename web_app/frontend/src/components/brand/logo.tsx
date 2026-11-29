import Image from "next/image";
import { cn } from "@/lib/utils";

type LogoProps = {
  /** Legacy variants all render Logo B. */
  variant?: "retro" | "pink" | "mono";
  className?: string;
  eager?: boolean;
  title?: string;
};

export default function Logo({ className, eager = false, title = "صحصح" }: LogoProps) {
  return (
    <Image
      src="/brand/logo-b.webp"
      width={640}
      height={692}
      alt={title}
      loading={eager ? "eager" : undefined}
      fetchPriority={eager ? "high" : undefined}
      unoptimized
      className={cn("inline-block h-auto", className)}
    />
  );
}
