"use client";

import { Minus } from "lucide-react";
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import Icon from "@/components/brand/icon";
import Cover from "@/components/brand/cover";
import { teamTone, toneAt } from "@/components/brand/tones";
import type { BoardCategory, Category, Tile } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type CategoryCardProps = {
  column: Omit<BoardCategory, "packId">;
  entry?: { category: Pick<Category, "coverUrl"> };
  toneIndex: number;
  selected: boolean;
  onSelect: (show: boolean) => void;
  canOpen: boolean;
  pending: string | null;
  onOpen: (boardPosition: number, questionPosition: number) => void;
};

function tileResult(tile: Tile) {
  if (tile.state === "unopened") return "لسه ما اتفتحش";
  if (tile.state === "opened") return "اتفتح ولسه مفيش نتيجة";
  if (tile.state === "revealed") return "الإجابة ظهرت ولسه مفيش نتيجة";
  const winner = tile.winningTeamNumber;
  return winner ? `اتلعب، كسبه الفريق ${winner === 1 ? "الأول" : "التاني"}` : "اتلعب من غير فايز";
}

function QuestionMarker({ tile }: { tile: Tile }) {
  const winner = tile.winningTeamNumber;
  const look = tile.state === "unopened" ? "bg-white"
    : tile.state !== "resolved" ? "board-marker-opened"
    : winner ? teamTone(winner).fill : "board-marker-no-winner bg-red";
  const label = `سؤال ${formatNumber(tile.basePoints)}، خانة ${formatNumber(tile.questionPosition)}: ${tileResult(tile)}`;
  return <span role="img" aria-label={label} title={label} className={cn("board-marker", look)} />;
}

export default function CategoryCard({ column, entry, toneIndex, selected, onSelect, canOpen, pending, onOpen }: CategoryCardProps) {
  const tone = toneAt(toneIndex);
  const frame = tone.border === "border-logo-blue" ? "border-cyan" : tone.border;
  const tiles = [...column.tiles].sort((a, b) => a.questionPosition - b.questionPosition);
  const left = tiles.filter((tile) => tile.state !== "resolved").length;
  const finished = tiles.length > 0 && left === 0;
  const count = `باقي ${formatNumber(left)}/${formatNumber(tiles.length)}`;
  const toggle = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    toggle.current?.focus({ preventScroll: true });
  }, [selected]);

  const select = (show: boolean) => {
    moveFocus.current = true;
    onSelect(show);
  };

  return (
    <article
      aria-label={column.name}
      onKeyDown={(event) => {
        if (event.key === "Escape" && selected) select(false);
      }}
    >
      <div className="board-category-box">
        <button
          ref={selected ? null : toggle}
          type="button"
          aria-expanded={false}
          aria-label={`${column.name}، ${finished ? "خلصت!" : count}. اعرض النقط`}
          onClick={() => select(true)}
          className={cn("board-category-face relative block cursor-pointer overflow-hidden bg-cream text-start focus-visible:outline-offset-[-6px]", frame, selected && "invisible")}
        >
          <Cover
            src={entry?.category.coverUrl}
            name={column.name}
            tone={toneIndex}
            className={cn("border-0", finished && "opacity-60 grayscale")}
            sizes="(min-width: 1280px) 185px, 16vw"
            eager
          />
          <span className="board-category-count" aria-hidden>{count}</span>
          {finished && <span className="board-category-stamp" aria-hidden>خلصت!</span>}
        </button>
        {/* The poster keeps its natural height when the points replace it. On short phones they fill the whole panel. */}
        {selected && <div className={cn("board-category-face board-category-points", frame)}>
          <button
            ref={toggle}
            type="button"
            aria-expanded
            aria-label={`${column.name}. ارجع للغلاف`}
            onClick={() => select(false)}
            className="board-category-back"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{column.name}</span>
            <Icon name="back" className="size-[1em] shrink-0" />
          </button>
          <ul className="board-points-grid" aria-label="نقط الأسئلة">
            {tiles.map((tile) => (
              <li
                key={tile.questionPosition}
                className="board-points-slot"
                style={{ "--slot-row": Math.ceil(tile.questionPosition / 2), "--slot-column": tile.questionPosition % 2 ? 1 : 2 } as CSSProperties}
              >
                <TileButton
                  tile={tile}
                  categoryName={column.name}
                  fill={tone.tile}
                  canOpen={canOpen}
                  busy={pending === `${column.boardPosition}:${tile.questionPosition}`}
                  locked={pending !== null}
                  onOpen={() => onOpen(column.boardPosition, tile.questionPosition)}
                />
              </li>
            ))}
          </ul>
        </div>}
      </div>
      <ul aria-label={`حالة أسئلة ${column.name}`} className="board-markers">
        {tiles.map((tile) => <li key={tile.questionPosition}><QuestionMarker tile={tile} /></li>)}
      </ul>
    </article>
  );
}

function TileButton({ tile, categoryName, fill, canOpen, busy, locked, onOpen }: {
  tile: Tile;
  categoryName: string;
  fill: string;
  canOpen: boolean;
  busy: boolean;
  locked: boolean;
  onOpen: () => void;
}) {
  const points = formatNumber(tile.basePoints);
  const base = "board-points-tile";
  const label = `${categoryName}، سؤال ${points}، خانة ${formatNumber(tile.questionPosition)}: ${tileResult(tile)}`;

  if (tile.state === "resolved") {
    const winner = tile.winningTeamNumber;
    return (
      <div role="img" aria-label={label} className={cn(base, winner ? teamTone(winner).fill : "border-navy/30 bg-navy/[0.12] text-navy/70")}>
        <span className={cn(!winner && "line-through decoration-[3px]")}>{points}</span>
        {winner ? (
          <span aria-hidden className="board-tile-winner">{formatNumber(winner)}</span>
        ) : (
          <Minus aria-hidden className="board-tile-winner p-0.5" strokeWidth={3} />
        )}
      </div>
    );
  }

  const started = tile.state !== "unopened";
  const look = started ? "border-dashed bg-cream text-navy"
    : cn("shadow-chip", fill === "bg-logo-blue text-white" ? "bg-cream text-navy" : fill.replace("text-white", "text-cream"));

  if (!canOpen) return <div role="img" aria-label={label} className={cn(base, look)}>{points}</div>;

  return (
    <button
      type="button"
      aria-label={label}
      aria-busy={busy || undefined}
      aria-disabled={locked}
      onClick={() => { if (!locked) onOpen(); }}
      className={cn(base, look, locked ? "cursor-wait opacity-60" : "cursor-pointer hover:outline-2 hover:outline-navy", busy && "ring-2 ring-yellow")}
    >
      {points}
    </button>
  );
}
