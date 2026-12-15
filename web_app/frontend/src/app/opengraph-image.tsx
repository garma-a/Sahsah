import { brandImage } from "./brand-image";
import { siteTitle } from "./site-metadata";

export const alt = siteTitle;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return brandImage(size);
}
