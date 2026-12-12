"use client";

import { useMemo } from "react";
import Button from "@/components/ui/button";
import Poster from "@/components/home/poster";
import Link from "next/link";
import type { ApiError } from "@/lib/api/client";
import type { Category } from "@/lib/api/types";
import { toShelves, type CategoriesState } from "@/lib/use-categories";
import { BOARD_SIZE } from "@/stores/draft-store";

const grid = "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 lg:gap-x-6";

type ShelvesProps = {
  state: CategoriesState;
  selected: string[];
  onToggle: (category: Category) => void;
  onRetry: () => void;
};

export default function Shelves({ state, selected, onToggle, onRetry }: ShelvesProps) {
  const categories = state.status === "ready" ? state.categories : null;
  const shelves = useMemo(() => (categories ? toShelves(categories) : []), [categories]);
  const toneOf = useMemo(() => new Map((categories ?? []).map((c, i) => [c.id, i])), [categories]);

  if (state.status === "loading") return <ShelfSkeleton />;
  if (state.status === "error") return <ShelfError error={state.error} onRetry={onRetry} />;
  if (!shelves.length) {
    return (
      <p className="mt-6 rounded-panel border-[3px] border-dashed border-navy/40 p-8 text-center text-lg font-medium">
        مفيش فئات متاحة دلوقتي. جرّب تفتح الصفحة تاني بعد شوية.
      </p>
    );
  }

  return (
    <div className="mt-6 space-y-8">
      {shelves.length > 1 && (
        <nav aria-label="أقسام الفئات" className="flex flex-wrap gap-2">
          {shelves.map((shelf) => (
            <Button key={shelf.id} asChild variant="outline" size="sm" className="shadow-none hover:bg-yellow">
              <Link href={`#shelf-${shelf.id}`}>{shelf.name}</Link>
            </Button>
          ))}
        </nav>
      )}
      {shelves.map((shelf, shelfIndex) => (
        <section key={shelf.id} aria-labelledby={`shelf-${shelf.id}`}>
          <div className="mb-4 flex items-center gap-4">
            <h3 id={`shelf-${shelf.id}`} tabIndex={-1} className="font-heading text-2xl leading-tight text-red sm:text-3xl">
              {shelf.name}
            </h3>
            <div aria-hidden className="h-[3px] flex-1 bg-red" />
          </div>
          <ul className={grid}>
            {shelf.categories.map((category, index) => (
              <li key={category.id}>
                <Poster
                  category={category}
                  toneIndex={toneOf.get(category.id) ?? index}
                  selected={selected.includes(category.id)}
                  full={selected.length >= BOARD_SIZE}
                  eager={shelfIndex === 0 && index < 4}
                  homeCaption
                  onToggle={onToggle}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ShelfSkeleton() {
  return (
    <div role="status" aria-label="بنحمّل الفئات" className="mt-6 space-y-8">
      {[0, 1].map((row) => (
        <div key={row}>
          <div className="h-10 w-48 rounded-md bg-navy/15" />
          <div className="mt-2 mb-4 h-[3px] w-full bg-navy/15" />
          <div className={grid}>
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className={"aspect-[2/3] border-[3px] border-navy/15 bg-navy/10"} />
            ))}
          </div>
        </div>
      ))}
      <span className="sr-only">بنحمّل الفئات…</span>
    </div>
  );
}

function ShelfError({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <div role="alert" className="card-sa7 mx-auto mt-8 max-w-md p-8 text-center">
      <p className="font-heading text-3xl">الفئات مش راضية تفتح</p>
      <p className="mt-3 text-lg">{error.message}</p>
      <Button onClick={onRetry} className="mt-6">
        جرّب تاني
      </Button>
    </div>
  );
}
