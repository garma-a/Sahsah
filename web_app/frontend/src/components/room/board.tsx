"use client";

import { useState } from "react";
import CategoryCard from "@/components/room/category-card";
import { cn } from "@/lib/utils";
import type { BoardCategory, Category } from "@/lib/api/types";

type BoardProps = {
  view: { board: Omit<BoardCategory, "packId">[] };
  packPreview?: boolean;
  activeTeamName?: string;
  categories: ReadonlyMap<string, { category: Pick<Category, "coverUrl">; index: number }>;
  /** The host can open tiles; viewers can inspect them. */
  canOpen: boolean;
  pending: string | null;
  onOpen: (boardPosition: number, questionPosition: number) => void;
};

export default function Board({ view, categories, canOpen, pending, onOpen, activeTeamName, packPreview }: BoardProps) {
  const [selected, setSelected] = useState<number | null>(packPreview ? 1 : null);
  const columns = [...view.board].sort((a, b) => a.boardPosition - b.boardPosition);
  return (
    <section aria-labelledby="board-title" className={cn("board-panel", packPreview && "board-panel-preview")}>
      <h2 id="board-title" tabIndex={-1} className={cn("board-title", packPreview && "sr-only")}>
        {activeTeamName ? <>دور <bdi>{activeTeamName}</bdi>: اختاروا فئة!</> : "لوحة الأسئلة"}
      </h2>
      <ol className={cn("board-posters", packPreview && "board-posters-preview")}>
        {columns.map((column, index) => {
          const entry = categories.get(column.categoryId);
          return (
            <li key={column.boardPosition} className="min-w-0">
              <CategoryCard
                column={column}
                entry={entry}
                toneIndex={entry?.index ?? index}
                selected={selected === column.boardPosition}
                onSelect={(show) => setSelected(show ? column.boardPosition : null)}
                canOpen={canOpen}
                pending={pending}
                onOpen={onOpen}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
