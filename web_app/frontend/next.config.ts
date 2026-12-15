import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: import.meta.dirname },
  outputFileTracingRoot: import.meta.dirname,
  async rewrites() {
    return [
      { source: "/favicon.ico", destination: "/icon1" },
      { source: "/icon.png", destination: "/icon2" },
      { source: "/apple-touch-icon.png", destination: "/apple-icon" },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      {
        source: "/preview",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; frame-src 'self'" },
        ],
      },
      {
        source: "/preview",
        has: [{ type: "query", key: "frame", value: "phone|desktop" }],
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; frame-src 'none'" },
        ],
      },
    ];
  },
  experimental: { agentUpgrade: "security" },
};

export default nextConfig;
