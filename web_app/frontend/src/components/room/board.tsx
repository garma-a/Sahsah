"use client";

import { useState } from "react";
import Bulbs from "@/components/brand/bulbs";
import CategoryCard from "@/components/room/category-card";
import { cn } from "@/lib/utils";
import type { BoardCategory, Category } from "@/lib/api/types";

type BoardProps = {
  view: { board: Omit<BoardCategory, "packId">[] };
  packPreview?: boolean;
  categories: ReadonlyMap<string, { category: Pick<Category, "coverUrl">; index: number }>;
  /** The host can open tiles; everyone else sees the same board and can flip cards to look. */
  canOpen: boolean;
  /** "boardPosition:questionPosition" of a command in flight. */
  pending: string | null;
  onOpen: (boardPosition: number, questionPosition: number) => void;
};

/**
 * Six category posters in a row. At most one card is held flipped
 * at a time; hovering flips a card as well. The cards are dealt in one after another when the board appears. The board is drawn only from the server's projection.
 */
export default function Board({ view, categories, canOpen, pending, onOpen, packPreview }: BoardProps) {
  const [open, setOpen] = useState<number | null>(packPreview ? 1 : null);
  const columns = [...view.board].sort((a, b) => a.boardPosition - b.boardPosition);
  return (
    <section
      aria-label="لوحة الأسئلة"
      className="relative flex min-h-0 flex-col rounded-card border-4 border-navy bg-navy p-1 shadow-chip short:rounded-panel short:border-[3px] short:p-0"
    >
      <Bulbs className="h-[22px] shrink-0 rounded-t-panel [background-position:center] short:h-1" />
      <ol className={cn("grid min-h-0 gap-3 rounded-panel border-[3px] border-cyan bg-cream p-4 lg:gap-5 lg:p-6 short:gap-1.5 short:border-2 short:p-0", packPreview ? "grid-cols-1" : "grid-cols-6")}>
        {columns.map((column, i) => (
          <li key={column.boardPosition} className={cn("relative min-h-0 min-w-0", packPreview ? "mx-auto h-[20rem] w-full max-w-xs" : "h-[min(22vw,18rem)] short:h-[max(197px,48dvh)]")}>
            <CategoryCard
              column={column}
              order={i}
              entry={categories.get(column.categoryId)}
              toneIndex={categories.get(column.categoryId)?.index ?? i}
              flipped={open === column.boardPosition}
              onFlip={(flipped) => setOpen(flipped ? column.boardPosition : null)}
              canOpen={canOpen}
              pending={pending}
              onOpen={onOpen}
            />
          </li>
        ))}
      </ol>
      <Bulbs className="h-[22px] shrink-0 rounded-b-panel [background-position:center] short:h-1" />
    </section>
  );
}
