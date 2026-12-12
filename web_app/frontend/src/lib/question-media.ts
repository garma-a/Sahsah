import type { MediaRef, QuestionView } from "@/lib/api/types";

/** The visible picture and playable clip in an already-authorized projection. */
export function questionMedia(view: Pick<QuestionView, "phase" | "audience" | "question" | "answer">, isHost: boolean) {
  const { question } = view;
  const answer = view.phase === "answer" ? view.answer : undefined;
  const answerImage = answer?.image;
  // An image-clues question shows its current clue card as the one picture. Older API projections carry it in a separate field.
  const clue = question.format === "IMAGE_CLUES" ? question.clue : undefined;
  const shown = answerImage ?? clue ?? ("image" in question ? question.image : undefined);
  const audio = isHost && view.audience === "host"
    ? answer?.forwardAudio ?? answer?.audio ?? ("audio" in question ? question.audio : undefined)
    : undefined;
  const refs: MediaRef[] = [shown, audio].filter((ref): ref is MediaRef => ref !== undefined);
  return { answerImage, shown, audio, refs };
}
