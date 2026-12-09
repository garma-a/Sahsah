/** Some browsers expose fullscreen on video only, or block page fullscreen by policy. */
export function supportsPageFullscreen(doc: Pick<Document, "fullscreenEnabled" | "exitFullscreen" | "documentElement">) {
  return doc.fullscreenEnabled === true && typeof doc.documentElement.requestFullscreen === "function" &&
    typeof doc.exitFullscreen === "function";
}

export function pageFullscreenState(doc: Document, phone: boolean) {
  if (doc.fullscreenElement) return "fullscreen";
  if (!supportsPageFullscreen(doc)) return "unavailable";
  return phone ? "phone" : "available";
}

let pendingEntry: Promise<void> | undefined;

export async function enterPageFullscreen(doc: Document) {
  if (pendingEntry) return;
  try {
    pendingEntry = doc.documentElement.requestFullscreen({ navigationUI: "hide" });
    await pendingEntry;
  } catch {
    // If the browser refuses entry, the page stays usable.
  } finally {
    pendingEntry = undefined;
  }
}

export async function exitPageFullscreen(doc: Document) {
  try {
    // Navigation may unmount the room before the browser finishes entering fullscreen.
    if (pendingEntry) await pendingEntry;
    if (doc.fullscreenElement) await doc.exitFullscreen();
  } catch {
    // The site exit control stays available if the browser refuses to leave fullscreen.
  }
}
