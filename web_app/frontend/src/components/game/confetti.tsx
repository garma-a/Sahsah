import type { CSSProperties } from "react";

// Brand-coloured paper scattered over the winner card, as in the draft. The pieces fall once and stay;
// with reduced motion they are simply there. Fixed positions keep server and client output identical.
const COLORS = ["bg-yellow", "bg-cyan", "bg-cream", "bg-green", "bg-navy"];
const PIECES = Array.from({ length: 40 }, (_, i) => ({
  top: (i * 37 + 11) % 92,
  left: (i * 53 + 7) % 96,
  turn: ((i * 67) % 180) - 90,
  wide: i % 3 === 0,
  delay: ((i * 29) % 70) / 100,
  color: COLORS[i % COLORS.length],
}));

export default function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {PIECES.map((piece, i) => (
        <span
          key={i}
          className={`absolute rounded-[1px] motion-safe:animate-confetti ${piece.color} ${piece.wide ? "h-1.5 w-3.5" : "h-2.5 w-1.5"} short:scale-75`}
          style={{ top: `${piece.top}%`, left: `${piece.left}%`, "--r": `${piece.turn}deg`, transform: `rotate(${piece.turn}deg)`, animationDelay: `${piece.delay}s` } as CSSProperties}
        />
      ))}
    </div>
  );
}
