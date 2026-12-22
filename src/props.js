/**
 * The things that show what he is doing: a bulb, a book, a terminal. Each is
 * drawn with a Pen to his right, around x 52, rows 3 to 28. What they stand for
 * and how they move is decided in scenes.js.
 */
import { PAPER, WHITE } from "./pen.js";

/** Colours the props share, so that the same thing is always the same colour. */
export const HUE = Object.freeze({
  text: "#9aa0ad", dark: "#59627c", screen: "#2f3850", dim: "#8d98b5", mint: "#9fe3b4", green: "#62b37c", red: "#d9685f",
  gold: "#f2cf5b", orange: "#ee9a4c", amber: "#dfa53c", blue: "#6aa3d8", purple: "#a48ad6", steel: "#b4b5c6", glass: "#d3ecf6",
  folder: "#efbc4f", folderBack: "#d49b35", cover: "#c8604f", cloud: "#8b90a6",
});

export function bulb(p, on, rays = on) {
  const glass = on ? HUE.gold : WHITE;
  p.layer(() => { p.oval(52, 10, 6, 6, glass, true); p.round(49, 14, 7, 4, 1, glass, true); });
  p.layer(() => p.round(50, 19, 5, 3, 1, HUE.steel, true));
  if (on) p.box(49, 7, 2, 2, WHITE);
  if (rays) for (const [x, y, w, h] of [[52, 0, 1, 2], [43, 10, 2, 1], [60, 10, 2, 1], [45, 3, 1, 1], [46, 4, 1, 1], [59, 3, 1, 1], [58, 4, 1, 1]]) p.box(x, y, w, h, HUE.amber);
}

/** A sheet of paper with a cut corner. */
export function page(p) { p.layer(() => p.poly([[45, 5], [56, 5], [60, 9], [60, 27], [45, 27]], PAPER)); }

/** A magnifying glass; (x, y) is the middle of the lens, and the handle runs down towards him. */
export function magnifier(p, x, y) {
  p.layer(() => p.line([x - 4, y + 4], [x - 7, y + 7], 2, "#a5714d"));
  p.layer(() => { p.oval(x, y, 5, 5, "#7d8496", true); p.oval(x, y, 3, 3, HUE.glass, true); });
  p.box(x - 1, y - 2, 2, 1, WHITE);
}

/** A pencil with its point at (x, y). */
export function pencil(p, x, y) {
  p.layer(() => { p.line([x - 2, y + 2], [x - 7, y + 7], 3, HUE.folder); p.put(x - 1, y + 1, "#f4dcb6"); });
  p.put(x, y, p.ink);
}

/** A window with a dark screen, 16 wide and 13 high from (45, 11). */
export function terminal(p) {
  p.layer(() => { p.round(43, 6, 20, 19, 2, HUE.screen, true); p.inside(() => p.box(43, 6, 20, 3, "#6c7690")); });
  p.put(45, 7, "#e88b77"); p.put(47, 7, "#efc463");
}

/** The web: a globe that turns once every `turn` 1. */
export function globe(p, x, y, r, turn) {
  const land = HUE.green, wide = r * 3.4, shift = (turn % 1) * wide;
  p.layer(() => {
    p.oval(x, y, r, r, "#79b4dc");
    p.inside(() => { for (const lap of [-wide, 0]) {
      const at = x - r + shift + lap;
      p.oval(at, y - 4, 4, 3, land, true); p.oval(at + 3, y + 3, 2.5, 4, land, true); p.oval(at + 15, y - 2, 3, 4, land, true); p.oval(at + 18, y + 6, 3, 2, land, true);
    } });
  });
}

/** A speech bubble with its tail towards him. */
export function bubble(p, w, h) {
  p.layer(() => { p.round(43, 3, w, h, 4, WHITE, true); p.poly([[44, h - 1], [42, h + 7], [44, h + 7], [43 + Math.min(10, w - 5), h + 2]], WHITE); });
}

/** A tick whose corner is at (x, y); size 4 is the big one. */
export function tick(p, x, y, size = 4, c = HUE.green) {
  p.layer(() => { p.line([x - size, y - size], [x, y], size, c); p.line([x, y], [x + size * 2, y - size * 2.5], size, c); });
}

/** A cross centred on (x, y), reaching r pixels each way. */
export function cross(p, x, y, r, w = 4) {
  p.layer(() => { p.line([x - r, y - r], [x + r, y + r], w, HUE.red); p.line([x + r, y - r], [x - r, y + r], w, HUE.red); });
}

export function question(p, x = 48, y = 4) {
  p.layer(() => p.art(["..XXXXXX..", ".XXXXXXXX.", "XXX....XXX", "XXX....XXX", ".......XXX", ".....XXXX.", "....XXXX..", "....XXX...", "....XXX...", "..........", "..........", "....XXX...", "....XXX..."], x, y, HUE.orange));
}

export function exclamation(p, x, y) {
  p.layer(() => { p.round(x, y, 5, 12, 1, HUE.red, true); p.round(x, y + 15, 5, 4, 1, HUE.red, true); });
}

/** An arrow going round in a circle; `a` is how far round it is, in radians. */
export function loopArrow(p, x, y, r, a, c) {
  p.layer(() => {
    for (let k = 0; k <= 46; k++) p.box(x + Math.cos(a + k / 10) * r - 1, y + Math.sin(a + k / 10) * r - 1, 3, 3, c);
    // The head, across the end of the arc and pointing on along it.
    const end = a + 4.6, tip = end + 0.75, on = (angle, radius) => [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    p.poly([on(end, r - 5), on(end, r + 5), on(tip, r)], c);
  });
}

/** `level` 0..1 is how far the red has climbed. */
export function thermometer(p, level, dx = 0) {
  p.at(dx, 0, () => {
    p.layer(() => { p.round(49, 2, 7, 19, 3, WHITE, true); p.oval(52, 23, 5, 5, WHITE, true); });
    p.oval(52, 23, 3, 3, HUE.red, true);
    const h = Math.round(3 + level * 13);
    p.box(51, 21 - h, 3, h, HUE.red);
    for (const y of [6, 10, 14]) p.box(54, y, 2, 1, HUE.text);
  });
}

export function rainCloud(p, t) {
  for (let i = 0; i < 5; i++) p.box(44 + i * 4, 15 + Math.floor((t * 14 + i * 5) % 14), 1, 2, HUE.blue);
  p.layer(() => { p.oval(48, 9, 5, 4, HUE.cloud); p.oval(55, 7, 6, 5, HUE.cloud); p.round(42, 8, 21, 7, 3, HUE.cloud); });
}

export function trophy(p) {
  p.layer(() => {
    for (const x of [46, 58]) p.oval(x, 8, 3, 3, HUE.gold, true);
    p.cut(() => { for (const x of [46, 58]) p.oval(x, 8, 1, 1, HUE.gold, true); });
    p.poly([[46, 3], [59, 3], [58, 11], [55, 15], [50, 15], [47, 11]], HUE.gold);
    p.inside(() => { p.box(55, 3, 4, 13, HUE.amber); p.box(49, 5, 1, 6, WHITE); });
    p.box(51, 15, 3, 5, HUE.amber);
  });
  p.layer(() => p.round(47, 20, 12, 5, 1, "#8a6a4f", true));
}

/** The letter Z, n pixels wide. */
export function zed(p, x, y, n, c) {
  p.box(x, y, n, 1, c); p.box(x, y + n - 1, n, 1, c);
  for (let i = 1; i < n - 1; i++) p.put(x + n - 1 - i, y + i, c);
}

/** A folder; `out` is how many pixels the paper in it sticks out. */
export function folder(p, out) {
  p.layer(() => { p.round(44, 8, 9, 5, 1, HUE.folderBack, true); p.round(44, 10, 18, 16, 1, HUE.folderBack, true); });
  if (out > 0) p.layer(() => { p.box(47, 14 - out, 12, 11, PAPER); });
  if (out > 3) p.box(49, 16 - out, 8, 1, HUE.text);
  p.layer(() => p.round(43, 14, 20, 12, 2, HUE.folder));
}

/** An arrow pointing down, its top at y. */
export function downArrow(p, x, y, c) {
  p.layer(() => { p.box(x - 1, y, 3, 5, c); p.art(["XXXXXXX", ".XXXXX.", "..XXX..", "...X..."], x - 3, y + 4, c); });
}

export function gear(p, x, y, turn) {
  p.layer(() => {
    for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) {
      const far = Math.hypot(i, j), tooth = Math.cos((Math.atan2(j, i) - turn) * 8) > 0 ? 9.6 : 7;
      if (far <= tooth && far > 2.6) p.put(x + i, y + j, i + j > 6 ? "#8f94a8" : HUE.steel);
    }
  });
}

/** A plug on a cable, and the socket it goes into. `dx` is how far it has moved over; `light` is the colour of the socket's lamp. */
export function plug(p, dx, light) {
  p.layer(() => { p.round(56, 6, 8, 17, 2, HUE.screen, true); });
  p.box(58, 9, 3, 2, light);
  p.box(56, 14, 3, 1, "#10131f"); p.box(56, 18, 3, 1, "#10131f");
  p.layer(() => p.line([43 + dx, 17], [42, 26], 1, HUE.dark));
  p.box(51 + dx, 14, 4, 1, p.ink); p.box(51 + dx, 18, 4, 1, p.ink);
  p.layer(() => p.round(44 + dx, 12, 7, 9, 2, HUE.orange));
}

export function clipboard(p) {
  p.layer(() => { p.round(44, 5, 18, 22, 2, "#a5714d", true); p.box(46, 8, 14, 17, PAPER); });
  p.layer(() => p.round(49, 3, 8, 4, 1, HUE.steel, true));
}
