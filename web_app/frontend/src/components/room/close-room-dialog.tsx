"use client";

import { DoorClosed } from "lucide-react";
import { useId, useRef, useState } from "react";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import { messageOf } from "@/lib/api/errors";
import { cn } from "@/lib/utils";

export default function CloseRoomDialog({ onConfirm, compact }: { onConfirm: () => Promise<void>; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const title = useId();
  const description = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="dark" size="sm" className={cn("border-cream px-2 max-sm:size-11 sm:px-3", compact && "short:size-11 short:px-0")} aria-haspopup="dialog"
        onClick={(event) => {
          event.currentTarget.focus();
          setError(null);
          dialog.current?.showModal();
          cancel.current?.focus();
        }}
      >
        <DoorClosed aria-hidden className={cn("size-5 sm:hidden", compact && "short:block")} />
        <span className={cn("max-sm:sr-only", compact && "short:sr-only")}>إنهاء الغرفة</span>
      </Button>
      <dialog ref={dialog} aria-labelledby={title} aria-describedby={description}
        onCancel={(event) => { if (inFlight.current) event.preventDefault(); }}
        className="card-sa7 m-auto max-h-[90dvh] w-[min(92vw,30rem)] space-y-3 overflow-y-auto overscroll-contain p-5 text-navy backdrop:bg-navy/70">
        <h2 id={title} className="font-heading text-2xl">إنهاء الغرفة؟</h2>
        <div id={description} className="space-y-2 text-base font-semibold">
          <p>كل اللاعبين هيخرجوا من الغرفة، وبعد ما تتقفل مش هتقدر تفتحها تاني.</p>
          <p>لو فيه لعبة شغّالة، التوكن بتاعها هيرجع بس لو لسه مفيش أي سؤال اتفتح.</p>
          <p>لو عايز تكمّل بعدين، ارجع للرئيسية واختار «كمّل الغرفة» لما ترجع.</p>
        </div>
        {error && <ErrorBanner>{error}</ErrorBanner>}
        <div className="flex flex-wrap gap-3">
          <Button ref={cancel} variant="outline" size="sm" disabled={busy} onClick={() => dialog.current?.close()}>إلغاء</Button>
          <Button size="sm" disabled={busy} onClick={confirm}>{busy ? "بنقفل الغرفة…" : "اقفل الغرفة"}</Button>
        </div>
      </dialog>
    </>
  );
}
