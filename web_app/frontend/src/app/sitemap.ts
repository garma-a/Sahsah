import type { MetadataRoute } from "next";
import { siteUrl } from "./site-metadata";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/tokens", "/join", "/contact", "/about", "/faq", "/privacy", "/terms"];
  return pages.map((path) => ({ url: new URL(path, siteUrl).href }));
}
