import type { MetadataRoute } from "next";
import { navy, siteDescription, siteName } from "./site-metadata";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteName,
    short_name: siteName,
    description: siteDescription,
    lang: "ar",
    dir: "rtl",
    start_url: "/",
    display: "standalone",
    orientation: "landscape",
    background_color: navy,
    theme_color: navy,
    icons: [
      { src: "/icon1", sizes: "192x192", type: "image/png" },
      { src: "/icon2", sizes: "512x512", type: "image/png" },
    ],
  };
}
