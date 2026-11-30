type PromotionSlide = {
  id: string;
  tag: string;
  title: string;
  body: string;
  image?: string;
  cta: { label: string; href: string };
};

// This payload will come from the admin in the future.
export const promotions: readonly PromotionSlide[] = [
  {
    id: "guess-the-place",
    tag: "فئة جديدة!",
    title: "خمّن المكان",
    body: "صور لأماكن من كل مصر.. تعرفها من نظرة؟",
    image: "/cinema/films/cairo.webp",
    cta: { label: "العبها دلوقتي", href: "/#shelves" },
  },
];
