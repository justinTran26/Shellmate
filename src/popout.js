/**
 * The pets in a small window of their own, to keep in a corner of the screen
 * while you work in something else. Where the browser can (Chrome and Edge),
 * the window stays on top of every other; elsewhere it is an ordinary one.
 * A page may have only one that stays on top, so they all share it.
 */
import { createDashboard } from "./dashboard.js";

/** Room for one pet, and the most of them side by side at first. The window can be resized, and they rearrange themselves. */
const TILE_W = 168, TILE_H = 186, ACROSS = 4, EDGE = 12;

/** Opens the window, on top if possible. Has to be called from a click. Null when the browser will not have it. */
async function openWindow(width, height) {
  const floating = window.documentPictureInPicture;
  if (floating) {
    try { return await floating.requestWindow({ width, height }); } catch { /* an ordinary window, then */ }
  }
  return window.open("", "shellmate-pets", `popup,width=${width},height=${height}`);
}

/**
 * @param {number} count how many pets there are now
 * @param {{ onOpen: (id: string) => void, onFrame: () => void, onClose: () => void }} handlers
 *        onOpen: a pet was clicked; onFrame: called for every picture this window shows; onClose: it was closed, by whoever
 * @returns {Promise<null | { board: object, close(): void }>} board: see dashboard.js
 */
export async function popOut(count, { onOpen, onFrame, onClose }) {
  const across = Math.min(ACROSS, Math.max(1, count)), down = Math.ceil(Math.max(1, count) / across);
  const win = await openWindow(across * TILE_W + EDGE, down * TILE_H + EDGE);
  if (!win) return null;
  const doc = win.document, list = doc.createElement("ul");
  const link = Object.assign(doc.createElement("link"), { rel: "stylesheet", href: new URL("styles.css", document.baseURI).href });
  doc.head.replaceChildren(link);
  doc.title = "Shellmate";
  doc.documentElement.lang = "en";
  doc.body.className = "mini";
  list.className = "mates";
  list.setAttribute("aria-label", "Live sessions");
  doc.body.replaceChildren(list);

  let over = false;
  const end = () => { if (!over) { over = true; onClose(); } };
  win.addEventListener("pagehide", end);
  const frame = () => {
    if (over) return;
    if (win.closed) { end(); return; }
    onFrame();
    win.requestAnimationFrame(frame);
  };
  win.requestAnimationFrame(frame);
  return { board: createDashboard(list, onOpen), close() { win.close(); end(); } };
}
