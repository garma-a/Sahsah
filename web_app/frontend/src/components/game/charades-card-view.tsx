"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Backdrop from "@/components/brand/backdrop";
import Logo from "@/components/brand/logo";
import FitBox from "@/components/ui/fit-box";
import RotateNotice from "@/components/ui/rotate-notice";
import MediaImage from "@/components/game/media-image";
import ErrorBanner from "@/components/ui/error-banner";
import { charadesCard } from "@/lib/api/endpoints";
import { asApiError } from "@/lib/api/errors";
import type { CharadesCard } from "@/lib/api/types";

type State = { status: "loading" } | { status: "closed" } | { status: "missing" } | { status: "error" } | { status: "ready"; card: CharadesCard };

/**
 * The private charades card on whoever scanned the code (ADR 0019). It only opens while the question is
 * on the board, so a closed or answered question explains that instead of showing the card.
 */
export default function CharadesCardView({ gameId, board, question, token }: { gameId: string; board: number; question: number; token: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(
    (signal?: AbortSignal) =>
      charadesCard(gameId, board, question, token, signal)
        .then((card) => setState({ status: "ready", card }))
        .catch((error: unknown) => {
          if (signal?.aborted) return;
          const status = asApiError(error).status;
          setState({ status: status === 409 || status === 410 ? "closed" : status === 404 || status === 400 ? "missing" : "error" });
        }),
    [gameId, board, question, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <div className="relative isolate flex h-dvh flex-col overflow-hidden bg-navy p-4">
      <RotateNotice />
      <Backdrop page="charades" />
      <FitBox innerClassName="items-center justify-center px-2 pb-3">
        <div className="flex w-full max-w-md flex-col items-center gap-4 short:max-w-none short:flex-row short:justify-center short:gap-6">
          <Link href="/" aria-label="صحصح، الصفحة الرئيسية" className="shrink-0 rounded-panel">
            <Logo variant="retro" eager className="w-24 short:w-20" />
          </Link>
          <main className="card-sa7 w-full p-5 short:rounded-panel short:p-3">
            <h1 className="text-center font-heading text-3xl leading-snug short:text-2xl">مثّل اللي في الكارت</h1>
            <p className="mt-1 text-center text-lg font-semibold text-navy short:text-base">من غير ولا كلمة! متورّيش الكارت لحد.</p>
            <div className="mx-auto mt-3 w-fit max-w-full">
              {state.status === "loading" && <MediaImage alt="كارت التمثيل" />}
              {state.status === "ready" && (
                <MediaImage url={state.card.url} alt="كارت التمثيل" onRetry={() => void load()} className="[&_img]:max-h-[54dvh] [&_img]:w-auto short:[&_img]:max-h-[48dvh]" />
              )}
              {state.status === "closed" && <ErrorBanner>السؤال ده اتقفل أو الإجابة ظهرت خلاص.</ErrorBanner>}
              {state.status === "missing" && <ErrorBanner>الكود ده مش شغال. امسح الكود اللي على الشاشة تاني.</ErrorBanner>}
              {state.status === "error" && (
                <div className="flex flex-col items-center gap-3">
                  <ErrorBanner>مش قادرين نجيب الكارت دلوقتي.</ErrorBanner>
                  <button type="button" onClick={() => void load()} className="min-h-11 rounded-pill border-[3px] border-navy bg-yellow px-5 font-extrabold shadow-chip hover:bg-cream">
                    جرّب تاني
                  </button>
                </div>
              )}
            </div>
          </main>
        </div>
      </FitBox>
    </div>
  );
}
