"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

type FitBoxProps = {
  children: React.ReactNode;
  className?: string;
  /** Classes for the inner column, which is at least as tall as the box so `flex-1` children can fill it. */
  innerClassName?: string;
};

/**
 * Fills the space its parent gives it without scrolling. A tall column reflows at a wider layout width
 * before scaling from the top centre, so its visible width still matches the box.
 * Content that fits keeps its natural width and has no transform.
 * Native <dialog>s inside still open in the top layer, unaffected by the scale.
 */
export default function FitBox({ children, className, innerClassName }: FitBoxProps) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = outer.current;
    const column = inner.current;
    if (!box || !column) return;
    const measure = () => {
      const room = box.clientHeight;
      const width = box.clientWidth;
      // Start every measurement at the natural width, including the observer pass after a width change.
      column.style.width = "";
      column.style.insetInlineStart = "";
      column.style.transform = "";
      const need = column.offsetHeight;
      if (!room || !width || need <= room + 1) return;

      // Try the scale for the natural height first. Reflow usually lets us raise it.
      let scale = room / need;
      let low = 0;
      let high = 1;
      for (let step = 0; step < 9; step++) {
        column.style.width = `${width / scale}px`;
        if (column.offsetHeight * scale <= room) low = scale;
        else high = scale;
        scale = (low + high) / 2;
      }

      if (low) {
        const fittedWidth = width / low;
        column.style.width = `${fittedWidth}px`;
        column.style.insetInlineStart = `${(width - fittedWidth) / 2}px`;
        column.style.transform = `scale(${low})`;
      } else {
        // Width-driven content can have no fitting scale at full width.
        column.style.width = "";
        column.style.transform = `scale(${room / need})`;
      }
    };
    measure();
    // Apply size changes outside observer delivery. The final width can notify us once more.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(box);
    observer.observe(column);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={outer} className={cn("relative min-h-0 flex-1 overflow-clip", className)}>
      <div
        ref={inner}
        className={cn("absolute inset-x-0 top-0 flex min-h-full origin-top flex-col", innerClassName)}
      >
        {children}
      </div>
    </div>
  );
}
