type BackdropSpec = {
  image: `/backdrops/${string}.webp`;
  wash: "cream" | "navy";
  strength: number;
};

// Swap page backdrops here until the settings move to the admin dashboard.
export const backdrops = {
  home: { image: "/backdrops/graffiti.webp", wash: "cream", strength: 0.1 },
  setup: { image: "/backdrops/wedding-gorilla.webp", wash: "cream", strength: 0.5 },
  lobby: { image: "/backdrops/ahwa.webp", wash: "cream", strength: 0.3 },
  board: { image: "/backdrops/ultras.webp", wash: "navy", strength: 0.5 },
  question: { image: "/backdrops/kahk-night.webp", wash: "navy", strength: 0.82 },
  winners: { image: "/backdrops/old-opera.webp", wash: "navy", strength: 0.55 },
  contact: { image: "/backdrops/eid-dinner.webp", wash: "cream", strength: 0.6 },
  join: { image: "/backdrops/microbus.webp", wash: "cream", strength: 0.15 },
  info: { image: "/backdrops/rooftops.webp", wash: "cream", strength: 0.6 },
  shop: { image: "/backdrops/stickers-beige.webp", wash: "cream", strength: 0.2 },
  charades: { image: "/backdrops/sahel.webp", wash: "navy", strength: 0.5 },
} satisfies Record<string, BackdropSpec>;

export type BackdropPage = keyof typeof backdrops;
