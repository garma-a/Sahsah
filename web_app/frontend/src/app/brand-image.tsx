import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { navy } from "./site-metadata";

export async function brandImage(size: { width: number; height: number }) {
  const logo = await readFile(join(process.cwd(), "src/app/icon.svg"), "base64");
  const preview = size.width !== size.height;
  const height = Math.round(size.height * (preview ? 0.84 : 0.94));

  return new ImageResponse(
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", ...size, background: navy }}>
      {preview && (
        <div style={{
          position: "absolute",
          top: 24,
          left: 24,
          right: 24,
          bottom: 24,
          border: "4px solid #2cc4d9",
          borderRadius: 32,
          boxShadow: "6px 6px 0 #ffd43b",
        }} />
      )}
      {/* ImageResponse renders embedded images directly at build time. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={`data:image/svg+xml;base64,${logo}`} height={height} />
    </div>,
    size,
  );
}
