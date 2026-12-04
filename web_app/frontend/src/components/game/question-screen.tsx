"use client";

import AwardPanel from "@/components/game/award-panel";
import HintStages from "@/components/game/hint-stages";
import HostBar, { type QuestionAction } from "@/components/game/host-bar";
import MediaImage from "@/components/game/media-image";
import { HostSound, ViewerSound } from "@/components/game/sound-card";
import { QRCodeSVG } from "qrcode.react";
import TimerDial from "@/components/game/timer-dial";
import type { Tone } from "@/components/brand/tones";
import ErrorBanner from "@/components/ui/error-banner";
import type { Auth } from "@/lib/api/client";
import type { AudioRef, ImageRef, MediaRef, Playback, QuestionContent, QuestionView, TeamNumber } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { mediaKey, useMediaLinks, type MediaLinks } from "@/lib/use-media-links";
import { cn } from "@/lib/utils";

type QuestionScreenProps = {
  view: Omit<QuestionView, "gameId" | "roomId" | "idleExpiresAt">;
  /** Unknown when this device opened the room mid-question: the question view itself names no category. */
  categoryName?: string;
  tone: Tone;
  /** This device runs the game: it gets the controls and the audio. */
  isHost: boolean;
  mediaSource: { gameId: string; auth: Auth } | { links: MediaLinks };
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
  /** The scores, shown at the foot of the side rail. */
  side?: React.ReactNode;
};

function promptOf(question: QuestionContent): string {
  if (question.format === "COMPOSED") return question.prompt ?? question.label;
  return "prompt" in question ? question.prompt : question.instruction;
}

function imageOf(question: QuestionContent): ImageRef | undefined {
  return "image" in question ? question.image : undefined;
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
  tone,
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
  side,
}: QuestionScreenProps) {
  const answering = view.phase === "question";
  const hostView = isHost && view.audience === "host";
  const { question, answer } = view;
  const promptImage = imageOf(question);
  const answerImage = answer?.image;

  // The clip this device may play: the question's, or the forward answer clip after the reveal. Viewers get none.
  const audio: AudioRef | undefined = hostView
    ? (answer?.forwardAudio ?? answer?.audio ?? ("audio" in question ? question.audio : undefined))
    : undefined;
  const hasSound = audio !== undefined || ("durationMs" in question && question.durationMs !== undefined);
  // A composed answer clip has its own length; every other clip is the question's.
  const soundMs = (answer?.audio && audio === answer.audio ? answer.durationMs : undefined) ?? ("durationMs" in question ? (question.durationMs ?? 0) : 0);
  // Only the host, and only after the reveal, has the forward (original) clip of a reversed question.
  const forwardClip = answer?.forwardAudio !== undefined && audio === answer.forwardAudio;

  // Pictures and the host's clip come over short-lived signed links, asked for only while this view carries them.
  // After the reveal only the picture on screen is needed (the answer image, else the question image).
  const shown = answerImage ?? promptImage;
  // A clue question keeps its picture and adds the latest clue card (each card repeats the earlier clues).
  const clue = answering && question.format === "IMAGE_CLUES" ? question.clue : undefined;
  const cardUrl = answering && question.format === "CHARADES" ? question.cardUrl : undefined;
  const refs: MediaRef[] = [shown, clue, audio].filter((ref): ref is MediaRef => ref !== undefined);
  const gameId = "gameId" in mediaSource ? mediaSource.gameId : null;
  const liveMedia = useMediaLinks(gameId, "auth" in mediaSource ? mediaSource.auth : { kind: "none" }, refs);
  const media = "links" in mediaSource ? mediaSource.links : liveMedia;
  const controls = view.controls ?? [];
  const stages = "stageSuggestions" in question && question.stageSuggestions ? { stageIndex: question.stageIndex, stageSuggestions: question.stageSuggestions } : undefined;
  const composedLabel = question.format === "COMPOSED" && question.prompt ? question.label : undefined;
  const hint = question.format === "AUDIO_VOICE" ? question.hint : undefined;
  const swatch = answer?.colorHex && /^#[0-9a-f]{3,8}$/i.test(answer.colorHex) ? answer.colorHex : undefined;
  const prompt = promptOf(question);
  const short = prompt.length <= 40 && !shown && !hasSound && !cardUrl;

  return (
    <section aria-labelledby="question-title" className="flex min-h-0 flex-1 flex-col gap-4 sm:flex-row short:flex-row short:gap-2">
      <div className="card-sa7 flex min-w-0 flex-1 flex-col p-5 ring-2 ring-cyan short:rounded-panel short:p-2.5 short:shadow-chip">
        <header className="flex flex-wrap items-start justify-between gap-3 short:gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-3 short:gap-1.5">
            {categoryName && (
              <p className={cn("max-w-full truncate rounded-pill border-[3px] bg-yellow px-4 py-1 font-heading text-2xl leading-tight text-navy short:px-2 short:text-lg", tone.border.replace("border-logo-blue", "border-navy"))}>{categoryName}</p>
            )}
            <p className="tabular flex items-center gap-2 rounded-pill border-[3px] border-navy bg-cream px-4 py-1 text-2xl leading-tight font-extrabold shadow-chip short:px-2 short:text-lg">
              <span className="sr-only">قيمة السؤال</span>
              {formatNumber(view.suggestedPoints)}
              <span className="text-base font-bold">نقطة</span>
              {view.suggestedPoints < view.basePoints && (
                <span className="text-base font-bold text-navy/70">
                  <span className="sr-only">من</span> {formatNumber(view.basePoints)}
                </span>
              )}
            </p>
          </div>
          {answering && (
            <div className="ms-auto">
              <TimerDial
                timer={view.timer}
                clockOffsetMs={clockOffsetMs}
                note={clockWaits(question) ? "الوقت بيبدأ لما الصورة تختفي" : undefined}
                soundQuestionKey={hostView && gameId ? `${gameId}:${view.boardPosition}:${view.questionPosition}` : undefined}
              />
            </div>
          )}
        </header>

        {/* The question reads across the top in one or two wide lines; a QR card or sound sits under it. A picture sits
            under it too, except on a phone held sideways, where it stands beside a wide text column so it stays big. */}
        <div className={cn("flex min-h-0 flex-1 flex-col items-center justify-center gap-5 py-4 short:gap-2 short:py-1", shown && "short:flex-row short:gap-4")}>
          <div className={cn("flex w-full min-w-0 max-w-5xl flex-col items-center gap-4 text-center short:max-w-none short:gap-2", shown && "short:flex-1")}>
            <h1
              id="question-title"
              tabIndex={-1}
              className={cn(
                "text-balance break-words font-sans font-extrabold text-navy focus:outline-none",
                answering
                  ? short
                    ? "text-5xl leading-[1.35] lg:text-7xl short:text-4xl"
                    : "text-3xl leading-[1.35] lg:text-5xl short:text-[clamp(1.5rem,3.35vw,2.25rem)]"
                  : "text-2xl leading-snug lg:text-3xl short:text-xl",
                // Beside a picture on a phone, smaller type keeps the question to two wide lines.
                shown && "short:text-xl short:leading-snug",
              )}
            >
              {prompt}
            </h1>
            {composedLabel && <p className="rounded-full border-[3px] border-navy bg-white px-5 py-1 font-heading text-xl">{composedLabel}</p>}
            {hint && answering && <p className="rounded-pill border-[3px] border-navy bg-cyan px-5 py-1 font-heading text-2xl short:text-base">تلميح: {hint}</p>}
            {stages && answering && <HintStages stageIndex={stages.stageIndex} suggestions={stages.stageSuggestions} />}
            {answer && (
              <div
                className="w-full max-w-4xl origin-top animate-[reveal_0.65s_ease-out_both] rounded-panel border-4 border-navy bg-green px-6 py-4 shadow-chip short:max-w-none short:px-3 short:py-1.5"
                role="status"
              >
                <p className="font-heading text-xl leading-none text-navy/70">الإجابة</p>
                <p className="mt-2 flex items-center justify-center gap-4 text-balance font-heading text-4xl leading-[1.3] lg:text-6xl short:text-3xl">
                  {swatch && <span aria-hidden className="size-14 shrink-0 rounded-full border-4 border-navy lg:size-20" style={{ backgroundColor: swatch }} />}
                  {answer.text}
                </p>
              </div>
            )}
          </div>
          {shown && (
            <div
              className={cn(
                "min-h-0 shrink short:max-w-[45%]",
                clue ? "grid w-full max-w-3xl grid-cols-[2fr_3fr] items-center gap-4" : "flex max-w-full flex-col items-center",
              )}
            >
              <MediaImage
                url={media.urls.get(mediaKey(shown))}
                failed={media.failed}
                onRetry={media.retry}
                alt={answerImage ? "صورة الإجابة" : "صورة السؤال"}
                className={cn(clue ? "w-full" : "w-fit max-w-full")}
              />
              {clue && (
                <MediaImage
                  url={media.urls.get(mediaKey(clue))}
                  failed={media.failed}
                  onRetry={media.retry}
                  alt="كارت التلميحات"
                  className="w-full"
                />
              )}
            </div>
          )}
          {cardUrl && (
            <div className="flex max-w-xl shrink-0 items-center gap-5 rounded-card border-[3px] border-navy bg-cream p-4 shadow-chip short:max-w-full short:gap-3 short:rounded-2xl short:p-2">
              <div className="w-40 shrink-0 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full lg:w-44 short:w-[clamp(4.5rem,18dvh,6rem)]">
                <QRCodeSVG value={cardUrl} size={176} level="M" marginSize={1} fgColor="#02011E" bgColor="#FFFFFF" role="img" title="كود كارت التمثيل" />
              </div>
              <div className="flex flex-col items-center gap-3 short:gap-2">
              <p className="text-center font-heading text-2xl leading-snug text-balance short:text-base">اللي هيمثّل يمسح الكود ويشوف الكارت لوحده</p>
              {hostView && (
                <a
                  href={cardUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center rounded-pill border-[3px] border-navy bg-yellow px-5 font-extrabold shadow-chip hover:bg-white short:px-3 short:text-sm"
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
                key={`${view.phase}:${mediaKey(audio)}`}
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
      </div>

      {/* The side rail: the host's controls or award step, and the scores. */}
      <aside className="flex shrink-0 flex-col gap-3 sm:w-72 lg:w-[21rem] short:w-1/3 short:gap-1.5">
        {problem && <ErrorBanner>{problem}</ErrorBanner>}
        {hostView ? (
          answering ? (
            <HostBar controls={controls} pending={pending} onAct={onAct} />
          ) : (
            <AwardPanel
              key={`${view.boardPosition}:${view.questionPosition}`}
              teams={view.teams}
              basePoints={view.basePoints}
              suggestedPoints={view.suggestedPoints}
              stageSuggestions={stages?.stageSuggestions}
              busy={pending !== null}
              canReturn={controls.includes("return_to_board")}
              onResolve={onResolve}
              onReturn={() => onAct("return_to_board")}
            />
          )
        ) : (
          !answering && <p className="text-center font-heading text-2xl text-cream">المضيف بيختار مين كسب السؤال…</p>
        )}
        <div className={cn("mt-auto", !answering && hostView && "short:hidden")}>{side}</div>
      </aside>
    </section>
  );
}
