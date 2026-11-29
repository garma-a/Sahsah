import Image from "next/image";
import { backdrops, type BackdropPage } from "@/lib/backdrops";

type BackdropProps = {
  page: BackdropPage;
  priority?: boolean;
};

export default function Backdrop({ page, priority = false }: BackdropProps) {
  const { image, wash, strength } = backdrops[page];

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
      <Image src={image} alt="" fill sizes="100vw" preload={priority} unoptimized className="object-cover" />
      <div className={wash === "cream" ? "absolute inset-0 bg-cream" : "absolute inset-0 bg-navy"} style={{ opacity: strength }} />
    </div>
  );
}
