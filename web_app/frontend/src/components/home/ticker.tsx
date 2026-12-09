import { cn } from "@/lib/utils";

// The approved promo ticker. Two copies of the track scroll by half their width, so the loop is seamless.
// With reduced motion the track stops and the first copy wraps as a static line.
const items = [
  "خصم ٢٠٪ على كل الهدايا",
  "تابعونا على السوشلز @sa7sa7",
  "من الاهرامات للمهرجانات",
  "شاركو بيج الكوميونيتي على",
];

function Track({ hidden }: { hidden?: boolean }) {
  return (
    <ul
      dir="rtl"
      aria-hidden={hidden || undefined}
      className="flex min-w-[100vw] shrink-0 items-center justify-around whitespace-nowrap motion-reduce:min-w-0 motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:whitespace-normal"
    >
      {items.map((item) => (
        <li key={item} className="flex items-center">
          <bdi>{item}</bdi>
          <span aria-hidden className="mx-6 text-yellow sm:mx-10">
            ★
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function Ticker({ className }: { className?: string }) {
  return (
    <div
      role="region"
      aria-label="إعلانات صحصح"
      className={cn("relative z-20 overflow-hidden border-b-4 border-cyan bg-red py-2.5 font-sans text-[0.95rem] font-extrabold text-cream", className)}
    >
      <div dir="ltr" className="flex w-max animate-ticker motion-reduce:w-full motion-reduce:animate-none">
        <Track />
        <span className="contents motion-reduce:hidden">
          <Track hidden />
        </span>
      </div>
    </div>
  );
}
