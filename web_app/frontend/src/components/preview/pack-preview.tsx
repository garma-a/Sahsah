"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Backdrop from "@/components/brand/backdrop";
import { toneAt } from "@/components/brand/tones";
import type { QuestionAction } from "@/components/game/host-bar";
import QuestionScreen from "@/components/game/question-screen";
import Board from "@/components/room/board";
import RoomShell from "@/components/room/room-shell";
import Scoreboard from "@/components/room/scoreboard";
import Button from "@/components/ui/button";
import ErrorBanner from "@/components/ui/error-banner";
import { ApiError, request } from "@/lib/api/client";
import { messageOf } from "@/lib/api/errors";
import { problemMessage } from "@/lib/api/problems";
import type { ContentPreview, ContentPreviewSlot, ContentPreviewStep, Team } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { mediaKey } from "@/lib/use-media-links";

const DEVICES = {
  // Phones play landscape only (DESIGN.md: designed at 932×430).
  phone: { name: "موبايل", width: 932, height: 430 },
  desktop: { name: "كمبيوتر", width: 1440, height: 900 },
} as const;
type Device = keyof typeof DEVICES;
type Selection = { slot: number; step: number };
const BOARD: Selection = { slot: 0, step: 0 };
const TEAMS: Team[] = [
  { number: 1, name: "الفريق الأول", score: "0" },
  { number: 2, name: "الفريق التاني", score: "0" },
];
const SCOREBOARD = <Scoreboard teams={TEAMS} members={[]} connected={new Set()} rail />;
const NOOP = () => {};

type FrameState = {
  type: "pack-preview:state";
  preview: ContentPreview;
  selection: Selection;
};

function stepsFor(slot: ContentPreviewSlot | undefined): ContentPreviewStep[] {
  const question = slot?.question;
  if (!question) return [];
  if ("steps" in question) return question.steps;

  // An incomplete question still has reviewable text. The frame calls out the missing material.
  const view = { question: { format: "STANDARD" as const, prompt: question.prompt }, suggestedPoints: slot.basePoints };
  return [
    { ...view, kind: "question" },
    { ...view, kind: "answer", answer: { format: "STANDARD", text: question.answer } },
  ];
}

function stepLabel(kind: ContentPreviewStep["kind"], index: number) {
  switch (kind) {
    case "question": return "السؤال";
    case "hint": return `تلميح ${formatNumber(index)}`;
    case "clue": return `كارت ${formatNumber(index)}`;
    case "memory_show": return "اعرض الصورة";
    case "memory_hide": return "اخفي الصورة";
    case "answer": return "الإجابة";
  }
}

export function PackPreview() {
  const previewToken = useRef<string>(undefined);
  const [state, setState] = useState<{ preview?: ContentPreview; problem?: string }>({});
  const [reload, setReload] = useState(0);
  const [selection, setSelection] = useState(BOARD);
  const [view, setView] = useState<Device | "both">("both");
  const retry = () => setReload((count) => count + 1);

  useEffect(() => {
    // Keep the grant in memory for retries and media renewal after clearing the address bar.
    if (previewToken.current === undefined) {
      const { hash, pathname, search } = window.location;
      previewToken.current = hash.slice(1);
      if (hash) window.history.replaceState(null, "", pathname + search);
    }
    const token = previewToken.current;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        if (!token) throw new ApiError(404, "PACK_PREVIEW_UNAVAILABLE");
        const preview = await request<ContentPreview>("/content-previews", {
          headers: { "X-Preview-Token": token },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setState({ preview });
        const now = Date.parse(preview.serverTime);
        const expiry = Date.parse(preview.expiresAt);
        const mediaRenewal = Math.min(...preview.links.map((link) => Date.parse(link.expiresAt))) - 60_000;
        if (expiry <= mediaRenewal) {
          timer = setTimeout(() => setState({ problem: problemMessage("PACK_PREVIEW_UNAVAILABLE", 404) }), Math.max(0, expiry - now));
        } else {
          timer = setTimeout(load, Math.max(1000, mediaRenewal - now));
        }
      } catch (cause) {
        if (!controller.signal.aborted) setState({ problem: messageOf(cause) });
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [reload]);

  const { preview, problem } = state;
  const steps = stepsFor(preview?.slots[selection.slot - 1]);
  const active = { ...selection, step: Math.min(selection.step, Math.max(0, steps.length - 1)) };

  return (
    <main className="relative isolate min-h-dvh bg-cream px-3 py-4 sm:px-5">
      <Backdrop page="home" />
      <div className="mx-auto flex max-w-[100rem] flex-col gap-5">
        <header className="rounded-panel border-[3px] border-navy bg-white px-4 py-3 shadow-chip">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-heading text-2xl leading-snug text-navy">معاينة — مش لعبة حقيقية</h1>
              {preview && <p className="font-bold text-navy">{preview.category.name} · باقة {formatNumber(preview.packNumber)}</p>}
            </div>
            {preview && (
              <div role="group" aria-label="طريقة العرض" className="flex flex-wrap gap-2">
                {(["both", "phone", "desktop"] as const).map((device) => (
                  <Button key={device} variant={view === device ? "yellow" : "outline"} size="sm" aria-pressed={view === device} onClick={() => setView(device)}>
                    {device === "both" ? "موبايل وكمبيوتر" : DEVICES[device].name}
                  </Button>
                ))}
              </div>
            )}
          </div>
          {preview && (
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t-2 border-navy/20 pt-3">
              <div className="flex items-center gap-2 font-extrabold">
                <label htmlFor="pack-preview-question">السؤال</label>
                <select id="pack-preview-question" className="min-h-11 rounded-pill border-[3px] border-navy bg-cream px-3 font-extrabold" value={active.slot}
                  onChange={(event) => setSelection({ slot: Number(event.target.value), step: 0 })}>
                  <option value={0}>لوحة الأسئلة</option>
                  {preview.slots.map(({ questionPosition }) => <option key={questionPosition} value={questionPosition}>{formatNumber(questionPosition)}</option>)}
                </select>
              </div>
              {steps.length > 0 && (
                <div role="group" aria-label="خطوات عرض السؤال" className="flex flex-wrap gap-2">
                  {steps.map(({ kind }, index) => (
                    <Button key={index} variant={active.step === index ? "yellow" : "outline"} size="sm"
                      aria-pressed={active.step === index} onClick={() => setSelection({ ...active, step: index })}>
                      {stepLabel(kind, index)}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}
        </header>
        {problem ? (
          <div className="flex flex-wrap items-center gap-3">
            <ErrorBanner>{problem}</ErrorBanner>
            <Button variant="outline" size="sm" onClick={retry}>جرّب تاني</Button>
          </div>
        ) : preview ? (
          <div className={view === "both" ? "grid grid-cols-[932fr_1440fr] items-start gap-2 sm:gap-4" : "grid justify-items-center"}>
            {view !== "desktop" && <DeviceFrame device="phone" preview={preview} selection={active} onSelect={setSelection} onRetry={retry} />}
            {view !== "phone" && <DeviceFrame device="desktop" preview={preview} selection={active} onSelect={setSelection} onRetry={retry} />}
          </div>
        ) : <p role="status" className="font-bold">بنحمّل المعاينة…</p>}
      </div>
    </main>
  );
}

function DeviceFrame({ device, preview, selection, onSelect, onRetry }: {
  device: Device;
  preview: ContentPreview;
  selection: Selection;
  onSelect: (value: Selection) => void;
  onRetry: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const { name, width, height } = DEVICES[device];

  useEffect(() => {
    const wrapper = viewport.current!;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) wrapper.style.setProperty("--preview-scale", String(entry.contentRect.width / width));
    });
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [width]);

  useEffect(() => {
    const origin = window.location.origin;
    const send = () => frame.current?.contentWindow?.postMessage({ type: "pack-preview:state", preview, selection } satisfies FrameState, origin);
    function receive(event: MessageEvent) {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === "pack-preview:ready") send();
      if (event.data?.type === "pack-preview:retry") onRetry();
      if (event.data?.type === "pack-preview:select") {
        const { slot, step } = event.data;
        if (Number.isInteger(slot) && slot >= 0 && slot <= 6 && Number.isInteger(step) &&
          step >= 0 && step < Math.max(1, stepsFor(preview.slots[slot - 1]).length)) onSelect({ slot, step });
      }
    }
    window.addEventListener("message", receive);
    send();
    return () => window.removeEventListener("message", receive);
  }, [preview, selection, onSelect, onRetry]);

  return (
    <figure className="min-w-0 w-full" style={{ maxWidth: width }}>
      <figcaption className="mb-1 font-extrabold">{name}</figcaption>
      <div ref={viewport} className="relative overflow-hidden rounded-panel bg-navy ring-2 ring-navy sm:ring-[3px]" style={{ aspectRatio: `${width} / ${height}` }}>
        <iframe ref={frame} title={`معاينة ${name}`} src={`/preview?frame=${device}`}
          width={width} height={height} referrerPolicy="no-referrer" className="absolute left-0 top-0 origin-top-left max-w-none"
          style={{ transform: "scale(var(--preview-scale, 0))" }} />
      </div>
    </figure>
  );
}

export function PackPreviewFrame() {
  const [state, setState] = useState<FrameState>();
  useEffect(() => {
    const origin = window.location.origin;
    function receive(event: MessageEvent) {
      if (event.origin === origin && event.source === window.parent && event.data?.type === "pack-preview:state") setState(event.data);
    }
    window.addEventListener("message", receive);
    window.parent.postMessage({ type: "pack-preview:ready" }, origin);
    return () => window.removeEventListener("message", receive);
  }, []);

  const links = state?.preview.links;
  const urls = useMemo(() => new Map(links?.map((link) => [mediaKey(link.ref), link.url])), [links]);
  if (!state) return <p className="p-4 font-bold text-cream" role="status">بنحمّل المعاينة…</p>;

  const { preview, selection } = state;
  const { slot, step: index } = selection;
  const selected = preview.slots[slot - 1];
  const steps = stepsFor(selected);
  const step = steps[index];
  const next = steps[index + 1];
  const select = (slot: number, step = 0) => window.parent.postMessage({ type: "pack-preview:select", slot, step }, window.location.origin);
  const goToBoard = () => select(0);
  const controls: QuestionAction[] = ["return_to_board"];
  if (next?.kind === "memory_show") controls.push("show_memory");
  if (next?.kind === "memory_hide") controls.push("hide_memory");
  if (next?.kind === "hint" || next?.kind === "clue") controls.push("advance_hint");
  if (steps.some(({ kind }) => kind === "answer") && !step?.answer && !["memory_show", "memory_hide"].includes(next?.kind ?? "")) controls.push("reveal_answer");

  return (
    <div className="relative isolate bg-navy text-navy">
      <Backdrop page={slot ? "question" : "board"} />
      <RoomShell stage isHost packPreview>
        {!slot ? (
          <div className="board-layout flex min-h-0 flex-1 flex-col justify-center gap-5">
            <Board packPreview categories={new Map([[preview.category.id, { category: preview.category, index: 0 }]])}
              view={{ board: [{
                boardPosition: 1, categoryId: preview.category.id, name: preview.category.name,
                tiles: preview.slots.map(({ basePoints, questionPosition }) => ({ basePoints, questionPosition, state: "unopened" })),
              }] }}
              canOpen pending={null} onOpen={(_board, question) => select(question)} />
            {SCOREBOARD}
          </div>
        ) : !selected?.question || !step ? (
          <section className="card-sa7 m-auto p-6 text-center">
            <h1 className="mb-4 font-heading text-3xl">السؤال ده لسه فاضي</h1>
            <Button variant="outline" size="sm" onClick={goToBoard}>ارجع للوحة</Button>
          </section>
        ) : (
          <QuestionScreen
            key={slot}
            view={{
              phase: step.answer ? "answer" : "question", audience: "host",
              boardPosition: 1, questionPosition: slot, basePoints: selected.basePoints,
              suggestedPoints: step.suggestedPoints, question: step.question, answer: step.answer,
              teams: TEAMS, timer: { state: "ready", remainingMs: 60000 }, controls,
            }}
            categoryName={preview.category.name} tone={toneAt(0)} isHost
            mediaSource={{ links: { urls, failed: false, retry: () => window.parent.postMessage({ type: "pack-preview:retry" }, window.location.origin) } }}
            clockOffsetMs={0} live playback={null} onPlayback={NOOP} pending={null}
            problem={"incomplete" in selected.question ? "السؤال ده لسه ناقص. اتأكد من الملفات والإعدادات في لوحة الإدارة." : null}
            onAct={(action) => {
              if (action === "return_to_board") goToBoard();
              else select(slot, action === "reveal_answer" ? steps.length - 1 : index + 1);
            }}
            onResolve={goToBoard} side={SCOREBOARD}
          />
        )}
      </RoomShell>
    </div>
  );
}
