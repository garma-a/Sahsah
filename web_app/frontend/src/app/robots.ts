import type { MetadataRoute } from "next";
import { siteUrl } from "./site-metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/room", "/account", "/settings", "/preview", "/act", "/new", "/sign-in"],
    },
    sitemap: new URL("/sitemap.xml", siteUrl).href,
  };
}
