import { cn } from "@/lib/utils";

/** Announces errors to screen readers. */
export default function ErrorBanner({ id, className, children }: { id?: string; className?: string; children: React.ReactNode }) {
  return (
    <p
      id={id}
      role="alert"
      className={cn("rounded-panel border-[3px] border-navy bg-white px-4 py-2.5 text-base font-semibold text-navy shadow-chip", className)}
    >
      {children}
    </p>
  );
}
