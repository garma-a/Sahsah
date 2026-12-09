/** Some browsers expose fullscreen on video only, or block page fullscreen by policy. */
export function supportsPageFullscreen(doc: Pick<Document, "fullscreenEnabled" | "exitFullscreen" | "documentElement">) {
  return doc.fullscreenEnabled === true && typeof doc.documentElement.requestFullscreen === "function" &&
    typeof doc.exitFullscreen === "function";
}
