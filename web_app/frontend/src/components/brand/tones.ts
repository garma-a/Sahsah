// Colour pairs for category poster frames, ribbons and board tiles.
export type Tone = {
  /** Poster frame. */
  border: string;
  /** Name ribbon: background and text colours. */
  ribbon: string;
  /** Board tile: background and text colours. */
  tile: string;
  /** Section rule under a shelf heading. */
  rule: string;
};

// Ribbons and tiles share a colour pair. Red and logo blue pair with white text,
// while cyan, green and yellow pair with navy text.
export const tones: Tone[] = [
  { border: "border-red", ribbon: "bg-red text-white", tile: "bg-red text-white", rule: "bg-red" },
  { border: "border-cyan", ribbon: "bg-cyan text-navy", tile: "bg-cyan text-navy", rule: "bg-red" },
  { border: "border-green", ribbon: "bg-green text-navy", tile: "bg-green text-navy", rule: "bg-logo-blue" },
  { border: "border-red", ribbon: "bg-red text-white", tile: "bg-red text-white", rule: "bg-cyan" },
  { border: "border-logo-blue", ribbon: "bg-logo-blue text-white", tile: "bg-logo-blue text-white", rule: "bg-red" },
  { border: "border-yellow", ribbon: "bg-yellow text-navy", tile: "bg-yellow text-navy", rule: "bg-red-dark" },
];

/** The two teams keep one colour everywhere: setup cards, lobby columns, tile winners and scores. */
export function teamTone(number: number): { fill: string; edge: string; score: string } {
  return number === 1
    ? { fill: "bg-cyan text-navy", edge: "border-cyan", score: "text-cyan" }
    : { fill: "bg-yellow text-navy", edge: "border-yellow", score: "text-yellow" };
}

export function toneAt(index: number): Tone {
  return tones[((index % tones.length) + tones.length) % tones.length];
}
