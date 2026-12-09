"use client";

import { Minus } from "lucide-react";
import { useRef } from "react";
import Icon from "@/components/brand/icon";
import Cover from "@/components/brand/cover";
import { teamTone, toneAt } from "@/components/brand/tones";
import type { BoardCategory, Category, Tile } from "@/lib/api/types";
import { formatDigits, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type CategoryCardProps = {
  column: Omit<BoardCategory, "packId">;
  /** Place on the board, which staggers the deal-in when the board appears. */
  order: number;
  entry?: { category: Pick<Category, "coverUrl">; index: number };
  toneIndex: number;
  /** This card is held flipped by a click, tap or Enter (hover flips it too, without holding it). */
  flipped: boolean;
  onFlip: (flipped: boolean) => void;
  /** The host can open tiles; everyone else sees the same card without controls. */
  canOpen: boolean;
  /** "boardPosition:questionPosition" of a command in flight. */
  pending: string | null;
  onOpen: (boardPosition: number, questionPosition: number) => void;
};

/** The team that won more of this category's points, or null on a tie or when nothing was awarded. */
function categoryWinner(tiles: Tile[]): 1 | 2 | null {
  let one = 0;
  let two = 0;
  for (const tile of tiles) {
    if (tile.state !== "resolved") continue;
    if (tile.winningTeamNumber === 1) one += tile.awardedPoints ?? 0;
    if (tile.winningTeamNumber === 2) two += tile.awardedPoints ?? 0;
  }
  return one === two ? null : one > two ? 1 : 2;
}

/** Tilts a card a few degrees toward a mouse pointer (CSS variables only, no re-render). Touch never tilts. */
function tilt(event: React.PointerEvent<HTMLElement>) {
  const card = event.currentTarget;
  if (event.pointerType !== "mouse") return;
  const box = card.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  card.style.setProperty("--tx", `${(x * 12).toFixed(2)}deg`);
  card.style.setProperty("--ty", `${(-y * 10).toFixed(2)}deg`);
}

function untilt(event: React.PointerEvent<HTMLElement>) {
  event.currentTarget.style.setProperty("--tx", "0deg");
  event.currentTarget.style.setProperty("--ty", "0deg");
}

/**
 * One category as a card with two faces that fills its board cell. The front is the cover poster with the name and
 * how many of its six tiles are left; the back lists the tiles with their points. The host opens a tile from the back.
 * The card lifts toward the viewer, then turns over (see .flip in globals.css). Question text never appears here.
 */
export default function CategoryCard({ column, order, entry, toneIndex, flipped, onFlip, canOpen, pending, onOpen }: CategoryCardProps) {
  const tone = toneAt(toneIndex);
  const tiles = [...column.tiles].sort((a, b) => a.questionPosition - b.questionPosition);
  const left = tiles.filter((tile) => tile.state !== "resolved").length;
  const finished = left === 0;
  const winner = finished ? categoryWinner(tiles) : null;
  const count = `${formatDigits(left)}/${formatDigits(tiles.length)} باقي`;

  const front = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLButtonElement>(null);
  // After a keyboard flip the focused face turns away, so focus follows to the face that is now showing.
  // The turned-away face leaves the tab order at the half-turn (see .flip-face), hence the short wait.
  const flip = (next: boolean, event: React.SyntheticEvent) => {
    onFlip(next);
    if ((event.nativeEvent as MouseEvent).detail !== 0 && event.type === "click") return;
    setTimeout(() => (next ? header.current : front.current)?.focus(), 550);
  };

  return (
    <article
      aria-label={column.name}
      data-flipped={flipped}
      className="flip absolute inset-0"
      style={{ "--i": order } as React.CSSProperties}
      onPointerMove={tilt}
      onPointerLeave={untilt}
      onKeyDown={(event) => {
        if (event.key === "Escape" && flipped) flip(false, event);
      }}
    >
      <div className="flip-lift">
        <div className="flip-inner">
          <button
            ref={front}
            type="button"
            aria-expanded={flipped}
            aria-label={`${column.name}، ${finished ? "خلصت" : `${formatDigits(left)} من ${formatDigits(tiles.length)} باقي`}. اقلب الكارت`}
            onClick={(event) => flip(true, event)}
            className={cn(
              "@container flip-face flip-front rounded-lg cursor-pointer overflow-hidden border-[3px] bg-cream text-start shadow-chip focus-visible:outline-offset-[-5px]",
              tone.border.replace("border-logo-blue", "border-navy"),
            )}
          >
            <Cover
              src={entry?.category.coverUrl}
              name={column.name}
              tone={toneIndex}
              className={cn("absolute inset-0 aspect-auto h-full", finished && "opacity-45 grayscale-[0.6]")}
              sizes="(min-width: 1280px) 185px, 16vw"
              eager
            />
            {!finished && (
              <span className="tabular absolute start-[4cqw] top-[4cqw] whitespace-nowrap @max-[160px]:top-auto @max-[160px]:bottom-[4cqw] rounded-full border-2 border-navy bg-cream px-[0.6em] py-[0.15em] text-[clamp(0.75rem,6.5cqw,1.15rem)] font-extrabold leading-tight text-navy shadow-[0_2px_0_var(--color-navy)]">
                {count}
              </span>
            )}
            <h3 className="sr-only">
              {column.name}
            </h3>
            {finished && (
              <span
                aria-hidden
                className={cn(
                  "absolute inset-x-[8%] top-[38%] rotate-[-14deg] rounded-lg border-4 border-navy py-1 text-center font-heading text-[clamp(1.25rem,15cqw,2.6rem)] leading-tight shadow-[0_5px_0_var(--color-navy)]",
                  winner ? teamTone(winner).fill : "bg-cream text-navy",
                )}
              >
                خلصت
              </span>
            )}
            <span aria-hidden className="flip-glare" />
          </button>

          <div className={cn("flip-face flip-back flex flex-col gap-2 rounded-lg border-[3px] bg-white p-2 shadow-chip [container-type:size] short:gap-[3px] short:p-[3px]", tone.border.replace("border-logo-blue", "border-navy"))}>
            <button
              ref={header}
              type="button"
              aria-label={`${column.name}. ارجع للغلاف`}
              onClick={(event) => flip(false, event)}
              className="flex h-auto min-h-11 shrink-0 cursor-pointer items-center justify-between gap-1 rounded-pill border-2 border-navy bg-yellow px-[4cqw] py-1 font-heading text-[clamp(0.85rem,min(10cqw,10cqh),1.4rem)] leading-snug text-navy"
            >
              <span className="min-w-0 text-balance">{column.name}</span>
              <Icon name="back" className="size-[1em] shrink-0" />
            </button>
            <ul className="tile-grid grid min-h-0 flex-1 grid-cols-2 grid-rows-3 gap-[3cqmin] short:gap-[3px]">
              {tiles.map((tile) => (
                <li key={tile.questionPosition} className="min-h-0">
                  <TileButton
                    tile={tile}
                    categoryName={column.name}
                    fill={tone.tile}
                    canOpen={canOpen}
                    busy={pending === `${column.boardPosition}:${tile.questionPosition}`}
                    disabledByOther={pending !== null}
                    onOpen={() => onOpen(column.boardPosition, tile.questionPosition)}
                  />
                </li>
              ))}
            </ul>
            <span aria-hidden className="flip-glare" />
          </div>
        </div>
      </div>
    </article>
  );
}

function TileButton({
  tile,
  categoryName,
  fill,
  canOpen,
  busy,
  disabledByOther,
  onOpen,
}: {
  tile: Tile;
  categoryName: string;
  fill: string;
  canOpen: boolean;
  busy: boolean;
  disabledByOther: boolean;
  onOpen: () => void;
}) {
  const points = formatNumber(tile.basePoints);
    // Sized from the card's back face (a size container), so the points stay big and readable on a phone.
  const base = "relative flex size-full items-center justify-center rounded-[clamp(0.5rem,4cqmin,0.9rem)] border-[3px] font-extrabold text-[clamp(1rem,min(16cqw,20cqh),2.4rem)] leading-none";

  if (tile.state === "resolved") {
    const winner = tile.winningTeamNumber ?? null;
    return (
      <div
        role="img"
        aria-label={`${categoryName} ${points}: خلص${winner ? ` وكسبه الفريق ${formatNumber(winner)}` : " من غير فايز"}`}
        className={cn(base, "border-navy", winner ? teamTone(winner).fill : "border-navy/30 bg-navy/[0.12] text-navy/50")}
      >
        <span className={cn(!winner && "line-through decoration-[3px]")}>{points}</span>
        {winner ? (
          <span
            aria-hidden
            className="absolute -end-1.5 -top-2 grid size-5 place-items-center rounded-full border-2 border-navy bg-cream font-sans text-[0.7rem] font-extrabold text-navy"
          >
            {formatNumber(winner)}
          </span>
        ) : (
          <Minus aria-hidden className="absolute -end-1.5 -top-2 size-5 rounded-full border-2 border-navy bg-cream p-0.5 text-navy" strokeWidth={3} />
        )}
      </div>
    );
  }

  const started = tile.state !== "unopened";
  const look = started ? "border-dashed border-navy bg-cream text-navy" : cn("border-navy shadow-chip", fill === "bg-logo-blue text-white" ? "bg-cream text-navy" : fill.replace("text-white", "text-cream"));
  const label = `${categoryName} ${points}${started ? "، اتفتح قبل كده" : ""}`;

  if (!canOpen) {
    return (
      <div role="img" aria-label={label} className={cn(base, look)}>
        {points}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-busy={busy || undefined}
      disabled={disabledByOther}
      onClick={onOpen}
      className={cn(
        base,
        look,
        "cursor-pointer transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-[3px] disabled:cursor-wait disabled:opacity-60",
        !started && "active:shadow-[0_1px_0_var(--color-navy)]",
        busy && "animate-pulse",
      )}
    >
      {points}
    </button>
  );
}
