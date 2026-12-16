"use client";

import AwardPanel from "@/components/game/award-panel";
import HintStages from "@/components/game/hint-stages";
import HostBar, { type QuestionAction } from "@/components/game/host-bar";
import MediaImage from "@/components/game/media-image";
import { HostSound, ViewerSound } from "@/components/game/sound-card";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef } from "react";
import TimerDial from "@/components/game/timer-dial";
import { teamTone } from "@/components/brand/tones";
import ErrorBanner from "@/components/ui/error-banner";
import type { AudioRef, Playback, QuestionContent, QuestionView, TeamNumber } from "@/lib/api/types";
import { formatNumber, formatScore } from "@/lib/format";
import { questionMedia } from "@/lib/question-media";
import { mediaKey, type MediaLinks } from "@/lib/use-media-links";
import { cn } from "@/lib/utils";

type QuestionScreenProps = {
  view: Omit<QuestionView, "gameId" | "roomId" | "idleExpiresAt">;
  /** Unknown when this device opened the room mid-question: the question view itself names no category. */
  categoryName?: string;
  /** This device runs the game: it gets the controls and the audio. */
  isHost: boolean;
  mediaSource: { gameId?: string; links: MediaLinks };
  clockOffsetMs: number;
  /** The live connection is up (the host clip pauses when it is not). */
  live: boolean;
  /** The host clip's mirrored play state, for viewers. */
  playback: Playback | null;
  /** Host only: an actual play, pause, seek or end of a clip. */
  onPlayback: (media: AudioRef, playing: boolean, positionMs: number) => void;
  /** Name of the command in flight, if any. */
  pending: string | null;
  problem: string | null;
  onAct: (name: QuestionAction) => void;
  onResolve: (winner: TeamNumber | null, points: number | undefined) => void;
  /** Optional room controls below the scores. */
  tools?: React.ReactNode;
};

function promptOf(question: QuestionContent): string {
  if (question.format === "COMPOSED") return question.prompt ?? question.label;
  return "prompt" in question ? question.prompt : question.instruction;
}

/** Memory has two quiet moments before the clock runs: the instruction, and the picture while it is shown. */
function clockWaits(question: QuestionContent): boolean {
  return question.format === "IMAGE_MEMORY" && (question.memoryPhase === "ready" || question.memoryPhase === "viewing_first");
}

function soundCaption(question: QuestionContent, forwardClip: boolean): string {
  if (question.format === "AUDIO_REVERSE") return forwardClip ? "المقطع الأصلي" : "المقطع معكوس";
  if (question.format === "AUDIO_VOICE") return "مين صاحب الصوت؟";
  return "اسمع المقطع";
}

/**
 * The open question and, after the reveal, its answer. Viewers and the host read the same screen; only the
 * host also gets the controls bar (question) or the award step (answer), and the sound. The projection
 * decides what each audience may see: this component never asks for what the view does not carry.
 */
export default function QuestionScreen({
  view,
  categoryName,
  isHost,
  mediaSource,
  clockOffsetMs,
  live,
  playback,
  onPlayback,
  pending,
  problem,
  onAct,
  onResolve,
  tools,
}: QuestionScreenProps) {
  const answering = view.phase === "question";
  const hostView = isHost && view.audience === "host";
  const { question } = view;
  const answer = answering ? undefined : view.answer;
  const { answerImage, shown, audio } = questionMedia(view, isHost);
  const hasSound = audio !== undefined || ("durationMs" in question && question.durationMs !== undefined);
  // A composed answer clip has its own length; every other clip is the question's.
  const soundMs = (answer?.audio && audio === answer.audio ? answer.durationMs : undefined) ?? ("durationMs" in question ? (question.durationMs ?? 0) : 0);
  // Only the host, and only after the reveal, has the forward (original) clip of a reversed question.
  const forwardClip = answer?.forwardAudio !== undefined && audio === answer.forwardAudio;

  const scoring = hostView && !answering;
  const cardUrl = answering && question.format === "CHARADES" ? question.cardUrl : undefined;
  const { gameId, links: media } = mediaSource;
  const controls = view.controls ?? [];
  const stages = "stageSuggestions" in question && question.stageSuggestions ? { stageIndex: question.stageIndex, stageSuggestions: question.stageSuggestions } : undefined;
  const composedLabel = question.format === "COMPOSED" && question.prompt ? question.label : undefined;
  const hint = question.format === "AUDIO_VOICE" ? question.hint : undefined;
  const swatch = answer?.colorHex && /^#[0-9a-f]{3,8}$/i.test(answer.colorHex) ? answer.colorHex : undefined;
  const prompt = promptOf(question);
  const centered = answering && !shown && !hasSound && !cardUrl;
  const revealRequested = useRef(false);
  const awardRail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (answering || !revealRequested.current) return;
    revealRequested.current = false;
    awardRail.current?.querySelector<HTMLElement>("#award-title")?.focus({ preventScroll: true });
  }, [answering]);

  const hostActions = { controls, pending, onAct };
  // On short phones the note is a chip beside the points: under the narrow dial it wraps to five lines.
  const timerNote = answering && clockWaits(question) ? "الوقت بيبدأ لما الصورة تختفي" : undefined;
  // Until a memory picture has been hidden once, showing or hiding it is the host's only next step.
  const memoryFirst = answering && !controls.includes("reveal_answer");

  return (
    <section aria-labelledby="question-title" className="flex flex-1 flex-col gap-3 rounded-card border-4 border-cyan bg-navy p-2 shadow-chip sm:flex-row sm:p-3 lg:gap-4 lg:p-4 short:gap-2 short:rounded-panel short:border-[3px] short:p-1.5">
      <div className={cn(
        "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-panel border-[3px] border-navy bg-cream p-3 text-navy lg:rounded-card lg:p-4 short:gap-1.5 short:rounded-panel short:p-2",
        centered ? "grid-rows-[auto_1fr_auto]" : "grid-rows-[auto_auto_1fr_auto]",
      )}>
        <div className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-start gap-2 self-start short:gap-1">
          {categoryName && (
            <p className="max-w-full rounded-lg border-[3px] border-navy bg-yellow px-3 py-1 font-heading text-lg leading-tight shadow-chip [overflow-wrap:anywhere] short:px-2 short:py-0.5 short:text-sm">{categoryName}</p>
          )}
          <p className="tabular rounded-pill border-[3px] border-navy bg-white px-3 py-1 font-heading text-lg leading-tight short:px-2 short:py-0.5 short:text-sm">
            <span className="sr-only">قيمة السؤال </span>
            {formatNumber(view.suggestedPoints)} نقطة
            {view.suggestedPoints < view.basePoints && (
              <span className="text-sm text-navy/75"> / <span className="sr-only">من </span>{formatNumber(view.basePoints)}</span>
            )}
          </p>
          {timerNote && view.timer.state === "ready" && (
            <p className="hidden rounded-pill border-[3px] border-navy bg-yellow px-2 py-0.5 font-heading text-sm leading-tight short:block">{timerNote}</p>
          )}
          {composedLabel && <p className="max-w-full rounded-pill border-[3px] border-navy bg-white px-3 py-1 font-heading text-base leading-tight [overflow-wrap:anywhere] short:px-2 short:py-0.5 short:text-sm">{composedLabel}</p>}
        </div>

        <h1
          id="question-title"
          tabIndex={-1}
          className={cn(
            "col-start-1 row-start-2 font-heading text-balance [overflow-wrap:anywhere] focus:outline-none",
            centered
              ? "col-span-2 mx-auto max-w-[24ch] self-center py-2 text-center text-[clamp(2.5rem,4.6vw,4.75rem)] leading-tight short:text-[clamp(1.5rem,4vw,2.75rem)]"
              : "self-start text-[clamp(1.5rem,2.65vw,2.25rem)] leading-tight short:text-xl",
            !answering && "col-span-2 text-[clamp(1.25rem,2.15vw,2rem)] short:text-lg",
          )}
        >
          {prompt}
        </h1>

        {answering && (
          <div className={cn("col-start-2 row-start-1 flex flex-row-reverse items-start gap-2 self-start short:gap-1", !centered && "row-span-2")}>
            <TimerDial
              timer={view.timer}
              clockOffsetMs={clockOffsetMs}
              note={timerNote}
              soundQuestionKey={hostView && gameId ? `${gameId}:${view.boardPosition}:${view.questionPosition}` : undefined}
            />
            {hostView && <div className="self-start pt-1 short:pt-0"><HostBar placement="timer" {...hostActions} /></div>}
          </div>
        )}

        {!centered && (
          <div className={cn(
            "col-span-2 row-start-3 flex min-w-0 flex-col items-center justify-center gap-3 pb-1 short:gap-2",
            shown && (answer || hasSound) && "short:flex-row",
          )}>
            {hint && answering && <p className="rounded-xl border-[3px] border-navy bg-cyan px-4 py-1 text-center font-heading text-xl [overflow-wrap:anywhere] short:text-sm">تلميح: {hint}</p>}
            {answer && (
              <div
                className={cn(
                  "w-full max-w-2xl rounded-panel border-[3px] border-navy bg-green px-4 py-2 text-center shadow-chip sm:px-6 short:px-2 short:py-1",
                  shown && "short:basis-2/5",
                )}
                role="status"
              >
                <p className="font-heading text-base short:text-sm">الإجابة</p>
                <div className="flex min-w-0 items-center justify-center gap-3">
                  {swatch && <span aria-hidden className="size-12 shrink-0 rounded-lg border-[3px] border-navy lg:size-16 short:size-8" style={{ backgroundColor: swatch }} />}
                  <p className={cn(
                    "min-w-0 text-balance font-heading leading-tight [overflow-wrap:anywhere]",
                    shown || hasSound ? "text-[clamp(1.5rem,2.65vw,2.625rem)] short:text-xl" : "text-[clamp(2rem,4vw,4rem)] short:text-3xl",
                  )}>{answer.text}</p>
                </div>
              </div>
            )}
            {shown && (
              <MediaImage
                key={mediaKey(shown)}
                url={media.urls.get(mediaKey(shown))}
                failed={media.failed}
                onRetry={media.retry}
                alt={answerImage ? "صورة الإجابة" : question.format === "IMAGE_CLUES" && question.stageIndex > 0 ? "كارت التلميحات" : "صورة السؤال"}
                questionFrame
                className="min-h-[clamp(10rem,24dvh,17rem)] w-full max-w-[54rem] flex-1 self-stretch p-[3px] short:min-h-28"
              />
            )}
            {cardUrl && (
              <div className="flex max-w-xl items-center gap-5 rounded-panel border-[3px] border-navy bg-white p-4 shadow-chip short:gap-3 short:p-2">
                <div className="w-[clamp(9rem,25dvh,15rem)] shrink-0 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full short:w-[clamp(5.5rem,28dvh,8rem)]">
                  <QRCodeSVG value={cardUrl} size={224} level="M" marginSize={4} fgColor="#02011E" bgColor="#FFFFFF" role="img" title="كود كارت التمثيل" />
                </div>
                <div className="flex flex-col items-center gap-3 short:gap-2">
                  <p className="text-center font-heading text-2xl leading-snug text-balance short:text-base">اللي هيمثّل يمسح الكود ويشوف الكارت لوحده</p>
                  {hostView && (
                    <a
                      href={cardUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-pill border-[3px] border-navy bg-yellow px-5 font-extrabold shadow-chip hover:bg-cream short:min-h-9 short:px-3 short:text-sm"
                    >
                      افتح الكارت هنا
                    </a>
                  )}
                </div>
              </div>
            )}
            {hasSound &&
              (audio ? (
                <HostSound
                  key={`${gameId}:${view.phase}:${mediaKey(audio)}`}
                  url={media.urls.get(mediaKey(audio))}
                  failed={media.failed}
                  onRetry={media.retry}
                  live={live}
                  durationMs={soundMs}
                  caption={soundCaption(question, forwardClip)}
                  onReport={(playing, positionMs) => onPlayback(audio, playing, positionMs)}
                />
              ) : (
                <ViewerSound
                  durationMs={soundMs}
                  caption={soundCaption(question, forwardClip)}
                  playback={playback}
                  clockOffsetMs={clockOffsetMs}
                />
              ))}
          </div>
        )}

        {((stages && answering) || (hostView && controls.length > 0)) && (
          <footer className={cn("col-span-2 flex flex-wrap items-end gap-2 pb-1 short:gap-1.5", centered ? "row-start-3" : "row-start-4")}>
            {stages && answering && <HintStages stageIndex={stages.stageIndex} suggestions={stages.stageSuggestions} />}
            {hostView && <HostBar placement="progress" {...hostActions} />}
            {hostView && !memoryFirst && <HostBar placement="memory" {...hostActions} />}
            {hostView && <div className="ms-auto"><HostBar placement="return" {...hostActions} /></div>}
          </footer>
        )}
      </div>

      <aside ref={awardRail} className="flex min-w-0 flex-col gap-2 text-navy sm:w-[30%] sm:shrink-0 lg:gap-3 short:gap-1.5">
        {(hostView || !answering || problem) && <div className="grid flex-1 content-center gap-3 rounded-panel border-[3px] border-navy bg-cream p-3 pb-4 lg:rounded-card lg:p-4 lg:pb-5 short:gap-2 short:p-2 short:pb-3">
          {problem && <ErrorBanner>{problem}</ErrorBanner>}
          {hostView ? (
            answering ? (
              memoryFirst ? <HostBar placement="memory" primary {...hostActions} /> : <HostBar placement="reveal" primary {...hostActions} onAct={(name) => {
                revealRequested.current = true;
                onAct(name);
              }} />
            ) : (
              <AwardPanel
                key={`${view.boardPosition}:${view.questionPosition}`}
                teams={view.teams}
                basePoints={view.basePoints}
                suggestedPoints={view.suggestedPoints}
                stageSuggestions={stages?.stageSuggestions}
                busy={pending !== null}
                onResolve={onResolve}
              />
            )
          ) : !answering && (
            <p role="status" className="text-center font-heading text-lg short:text-sm">المضيف بيختار مين كسب السؤال…</p>
          )}
        </div>}

        {/* Short phones: while the host scores, the team buttons carry the scores, so this and the tools give them their room. */}
        <dl aria-label="النتيجة الحالية" className={cn("mt-auto grid gap-1.5 rounded-panel border-[3px] border-navy bg-red p-1.5 shadow-chip short:gap-1 short:p-1", scoring && "short:hidden")}>
          {view.teams.map((team) => (
            <div key={team.number} className="flex min-w-0 items-center justify-between gap-2 rounded-xl border-2 border-navy bg-cream p-1.5 short:gap-1 short:p-1">
              <dt className={cn("min-w-0 rounded-md border-2 border-navy px-2 py-0.5 font-heading leading-tight [overflow-wrap:anywhere] short:px-1 short:text-sm", teamTone(team.number).fill)}>{team.name}</dt>
              <dd className="flex shrink-0 items-center gap-1 pe-1">
                <span className="tabular font-score text-3xl leading-none short:text-2xl">{formatScore(team.score)}</span>
                <span className="text-sm font-bold short:sr-only">نقطة</span>
              </dd>
            </div>
          ))}
        </dl>
        {tools && <div className={cn("contents", scoring && "short:hidden")}>{tools}</div>}
      </aside>
    </section>
  );
}
