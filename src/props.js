/**
 * The things that show what he is doing: a bulb, a book, a terminal. Each is
 * drawn with a Pen to his right, around x 52, rows 3 to 28. What they stand for
 * and how they move is decided in scenes.js.
 */
import { PAPER, WHITE, shade } from "./pen.js";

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

/** A thought: a cloud, with two small ones leading up to it from his head. */
export function thought(p) {
  p.layer(() => { for (const [x, y, rx, ry] of [[48, 8, 5, 5], [55, 7, 6, 5], [60, 11, 4, 5], [46, 13, 4, 4], [52, 15, 6, 5], [58, 16, 4, 4]]) p.oval(x, y, rx, ry, WHITE, true); });
  p.layer(() => p.oval(45, 23, 1.6, 1.6, WHITE, true));
  p.layer(() => p.box(41, 27, 2, 2, WHITE));
}

/**
 * What each guy turns over in his mind while he thinks (see `thought` in guys.js). Each fits in the cloud, from (46, 5) to
 * (60, 18), and begins again after THOUGHT_S seconds.
 */
export const THOUGHT_S = 4;
export const THOUGHTS = Object.freeze({
  /** Two gears, one turning the other. */
  gears(p, u, b) {
    const wheel = (x, y, turn, c) => {
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
        const far = Math.hypot(i, j);
        if (far > 1 && far <= (Math.cos((Math.atan2(j, i) - turn) * 6) > 0 ? 4.3 : 3)) p.put(x + i, y + j, c);
      }
    };
    const turn = u / THOUGHT_S * Math.PI;
    wheel(49, 9, turn, HUE.dark); wheel(56, 13, Math.PI / 6 - turn, b);
  },
  /** Blocks that drop into a tower, one on top of the other. */
  blocks(p, u) {
    [HUE.blue, HUE.gold, HUE.red].forEach((c, i) => {
      const y = 15 - i * 4, x = 50 + [0, 1, 0][i], from = u - i * 0.8;
      if (from >= 0 && u < THOUGHT_S - 0.4) { const top = Math.min(y, 4 + Math.round(from * 30)); p.box(x, top, 6, 4, c); p.box(x, top + 3, 6, 1, shade(c)); }
    });
  },
  /** A ball of yarn that rolls away from its thread, and back. */
  yarn(p, u) {
    const out = Math.round((1 - Math.cos(u / THOUGHT_S * 2 * Math.PI)) * 4.5), x = 49 + out, y = 13, a = out / 4;
    p.box(46, 17, x - 46, 1, HUE.red);
    p.oval(x, y, 4, 4, HUE.red, true);
    for (const bow of [-2, 0, 2]) for (let k = -3; k <= 3; k++) {
      const i = Math.round(Math.cos(a) * k - Math.sin(a) * bow), j = Math.round(Math.sin(a) * k + Math.cos(a) * bow);
      if (Math.hypot(i, j) <= 3.6) p.put(x + i, y + j, shade(shade(HUE.red)));
    }
  },
  /** Stars, joined up one by one until they make a picture. */
  stars(p, u) {
    const sky = [[47, 13], [50, 7], [55, 10], [59, 7], [57, 15]], n = Math.floor(u / 0.6);
    for (let i = 1; i < sky.length; i++) if (n >= i) p.line(sky[i - 1], sky[i], 1, HUE.text);
    for (const [i, [x, y]] of sky.entries()) { p.box(x - 1, y, 3, 1, n >= i ? HUE.amber : HUE.text); p.box(x, y - 1, 1, 3, n >= i ? HUE.amber : HUE.text); }
  },
  /** A fish that swims past, again and again. */
  fish(p, u) {
    const x = 47 + Math.round(u * 3) % 12, y = 11 + Math.round(Math.sin(u * Math.PI));
    p.oval(x, y, 3, 2, HUE.blue, true); p.poly([[x - 3, y], [x - 6, y - 2], [x - 6, y + 3]], HUE.blue);
    p.put(x + 2, y - 1, "#14122a");
  },
  /** The sun, coming up over a field. */
  sun(p, u) {
    const y = 17 - Math.min(6, Math.floor(u * 3));
    p.oval(53, y, 3, 3, HUE.gold, true);
    if (u > 2) for (const [dx, dy] of [[-5, 0], [5, 0], [0, -5], [-4, -4], [4, -4]]) p.put(53 + dx, y + dy, HUE.orange);
    p.box(46, 16, 15, 2, "#8fd08f");
  },
  /** A bug, running about. It does not end well for the bug. */
  bug(p, u) {
    const run = Math.min(u, 3), x = 48 + Math.floor(run * 3), y = 12 + [0, -1, 0, 1][Math.floor(run * 4) % 4], step = Math.floor(u / 0.15) % 2;
    if (u > 3.2) return p.art(["X...X", ".X.X.", ".....", ".X.X.", "X...X"], x - 1, y - 2, "#e8688a");
    for (const i of [-2, 0, 2]) p.box(x + i + 1 - step, y - 3, 1, 7, "#3a3347");   // its legs
    p.oval(x, y, 3, 2, HUE.red, true); p.box(x - 3, y, 7, 1, shade(HUE.red)); p.oval(x + 4, y, 1, 1, "#3a3347", true);
  },
  /** Something from space, one step at a time: to the right, and back. */
  invader(p, u) {
    const n = Math.floor(u * 2), x = 47 + Math.min(n % 8, 7 - n % 8);
    p.art(n % 2 ? ["..X...X..", "...XXX...", "..X.X.X..", ".XXXXXXX.", "X.XXXXX.X", "..X...X.."] : ["..X...X..", "X..XXX..X", "X.X.X.X.X", "XXXXXXXXX", "..XXXXX..", ".X.....X."], x, 8, HUE.purple);
  },
});

/** A mug of something hot, in colour `c` with `mark` on it. The steam above it goes round every 2 seconds. */
export function mug(p, c, mark, t) {
  for (const [x, up] of [[48, 0], [53, 1]]) for (let i = 0; i < 7; i++) {
    const sway = Math.round(Math.sin((t / 2 + i / 7 + up / 2) * 2 * Math.PI));
    p.box(x + sway, 4 + i, 2, 1, i < 2 ? "#dfe2ea" : "#b9bfcd");
  }
  p.layer(() => { p.oval(59, 19, 3, 4, c, true); p.cut(() => p.oval(59, 19, 1, 2, c, true)); p.round(44, 13, 14, 14, 2, c); });
  p.box(45, 14, 12, 2, "#6b4a35");
  p.art(mark, 48, 18, p.ink);
}

/**
 * A flag on a pole at x 44, its top at `y`; the cloth waves once every 2 seconds. `sign` is what is on it, in rows of
 * pixels as wide as the cloth.
 */
export function flag(p, y, t, c, sign) {
  p.layer(() => p.box(44, y, 2, 25, "#a5714d"));
  p.layer(() => { for (let i = 0; i < 16; i++) {
    const wave = i / 16 * 2 - t, dy = Math.round(Math.sin(wave * Math.PI) * Math.min(1, i / 5));
    p.box(46 + i, y + 1 + dy, 1, 12, Math.cos(wave * Math.PI) < -0.5 ? shade(c) : c);
    sign.forEach((row, j) => { if (row[i] === "X") p.put(46 + i, y + 3 + dy + j, WHITE); });
  } });
}

/** What can be on a flag: it is finished, or it was stopped. */
export const SIGNS = Object.freeze({
  tick: ["............XX..", "...........XX...", "..........XX....", "...XX....XX.....", "....XX..XX......", ".....XXXX.......", "......XX........"],
  pause: ["....XXX..XXX....", "....XXX..XXX....", "....XXX..XXX....", "....XXX..XXX....", "....XXX..XXX....", "....XXX..XXX....", "....XXX..XXX...."],
});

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

/** A board on a stick with a question mark on it, its top at `y`. */
export function board(p, y) {
  p.layer(() => p.box(53, y + 15, 2, 14 - y, "#a5714d"));
  p.layer(() => p.round(45, y, 18, 17, 2, HUE.orange));
  p.art(["..XXXX..", ".XX..XX.", ".XX..XX.", ".....XX.", "....XX..", "...XX...", "...XX...", "........", "...XX...", "...XX..."], 50, y + 3, WHITE);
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

/** A parcel with tape round it. `drop` is how far above it whatever goes in still is; at 0 it is in, and the lid is shut. */
export function parcel(p, drop) {
  const card = "#c9925c";
  if (drop > 0) {
    p.layer(() => p.box(48, 14 - drop, 10, 8, PAPER));
    p.box(50, 16 - drop, 6, 1, HUE.text); p.box(50, 18 - drop, 4, 1, HUE.text);
    p.layer(() => { p.line([46, 13], [42, 9], 2, shade(card)); p.line([60, 13], [64, 9], 2, shade(card)); });   // its lid stands open
  }
  p.layer(() => { p.round(45, 13, 17, 14, 1, card); if (drop <= 0) p.box(52, 13, 3, 14, "#ecd2a4"); });
}

/** A cardboard box that stands open, and the sheet that goes into it, `drop` pixels above where it ends up. See parcel for the box when it is shut. */
export function openBox(p, drop) {
  const card = "#c9925c";
  p.layer(() => { p.line([46, 15], [42, 11], 2, shade(card)); p.line([61, 15], [65, 11], 2, shade(card)); });
  p.layer(() => { p.box(48, 16 - drop, 11, 9, PAPER); p.cut(() => p.box(40, 17, 30, 20, WHITE)); });
  if (drop > 2) p.box(50, 18 - drop, 7, 1, HUE.text);
  if (drop > 4) p.box(50, 20 - drop, 5, 1, HUE.text);
  p.layer(() => { p.round(45, 16, 17, 11, 1, card); p.box(45, 16, 17, 1, shade(card)); });
  p.box(49, 21, 5, 1, "#ecd2a4");
}

/** A rocket without its fire. */
function hull(p) {
  p.layer(() => { p.poly([[49, 13], [45, 19], [45, 22], [50, 19]], HUE.red); p.poly([[58, 13], [62, 19], [62, 22], [57, 19]], HUE.red); });
  p.layer(() => { p.poly([[53, 1], [54, 1], [58, 8], [58, 20], [49, 20], [49, 8]], "#f2f3f8"); p.inside(() => { p.box(48, 0, 12, 6, HUE.red); p.box(56, 6, 3, 15, "#cfd3e2"); }); });
  p.layer(() => p.oval(53, 11, 2, 2, HUE.blue, true));
  p.put(52, 10, WHITE);
}

/** A rocket that is about to go. `dx` shakes it, and `smoke` 0..1 is how far its smoke has spread. */
export function launch(p, dx, smoke) {
  p.at(dx, 1, () => hull(p));
  const r = 1.5 + smoke * 2, out = 3 + smoke * 4;
  p.layer(() => { for (const [x, k] of [[53, 1], [53 - out, 0.9], [54 + out, 0.9]]) p.oval(Math.round(x), 26, r * k + 0.6, r * k, "#e8eaf2", true); });
}

/** A rocket on its way up, and the air rushing past it. It goes round every 0.8 seconds. */
export function rocket(p, t) {
  const y = Math.round(Math.sin(t / 0.8 * 2 * Math.PI)), burn = Math.floor(t / 0.08) % 2, down = Math.floor(t / 0.8 * 28);
  for (const [x, from] of [[44, 0], [47, 15], [60, 8], [63, 21]]) p.box(x, (from + down) % 28, 1, 4, WHITE);
  p.at(0, y, () => {
    p.layer(() => { p.poly([[50, 20], [57, 20], [55, 27 + burn], [53.5, 29], [52, 27 + burn]], HUE.orange); });
    p.box(52, 20, 3, 4 + burn, HUE.gold);
    hull(p);
  });
}

/** The sign for a pull request: a line that goes on, and one that wants to join it. 12 wide and 10 high, from (x, y). */
export function pullSign(p, x, y) {
  p.art(["XXX....X....", "X.X...X.....", "XXX..XXXXX..", ".X....X...X.", ".X.....X..X.", ".X........X.", ".X........X.", "XXX......XXX", "X.X......X.X", "XXX......XXX"], x, y, HUE.purple);
}

/** A paper plane with its nose at (x, y), flying up to the right. */
export function plane(p, x, y) {
  p.layer(() => { p.poly([[x, y], [x - 16, y + 5], [x - 10, y + 8]], WHITE); p.poly([[x, y], [x - 10, y + 8], [x - 8, y + 14], [x - 6, y + 10]], "#cfd6ea"); p.poly([[x, y], [x - 6, y + 9], [x - 1, y + 12]], WHITE); });
}

/** Two pieces of a puzzle, each `gap` pixels away from where they fit together. */
export function pieces(p, gap) {
  p.layer(() => { p.round(45 - gap, 9, 8, 13, 1, HUE.blue); p.cut(() => p.oval(52 - gap, 15, 2, 2, WHITE, true)); });
  p.layer(() => { p.round(54 + gap, 9, 8, 13, 1, HUE.orange); p.oval(52 + gap, 15, 1.6, 1.6, HUE.orange, true); });
}

/** A top hat standing on its brim's far side, with somebody in it. `out` is how far out each of `xs` has come, in pixels. */
export function magicHat(p, xs, out) {
  const felt = "#3f4258";
  for (const x of xs) p.layer(() => {
    const y = 28 - out;
    for (const m of [-2, 1]) p.box(x + m, y - 10, 2, 8, WHITE);
    p.oval(x, y, 3.6, 3.6, WHITE, true);
    for (const m of [-2, 1]) p.box(x + m + (m < 0 ? 1 : 0), y - 9, 1, 5, "#f0a9b4");
    p.box(x - 2, y - 1, 1, 2, p.ink); p.box(x + 2, y - 1, 1, 2, p.ink); p.put(x, y + 1, "#e07f92");
    p.cut(() => p.box(40, 19, 30, 30, WHITE));   // the rest of him is inside
  });
  p.layer(() => { p.round(46, 18, 15, 10, 1, felt); p.box(46, 20, 15, 2, HUE.red); });
  p.layer(() => p.round(43, 17, 21, 2, 1, felt, true));
}

/** The course of a wall: where each of its ten bricks goes, the lowest first. */
const COURSES = [[44, 24, 6], [51, 24, 6], [58, 24, 5], [44, 20, 3], [48, 20, 6], [55, 20, 6], [62, 20, 1], [44, 16, 6], [51, 16, 6], [58, 16, 5]];
export const BRICKS = COURSES.length;
/** A brick wall with `n` bricks laid, the newest still a little above its place by `drop`. Returns the middle of the newest, for his hand. */
export function wall(p, n, drop) {
  COURSES.slice(0, n).forEach(([x, y, w], i) => { const up = i === n - 1 ? drop : 0; p.layer(() => { p.box(x, y - up, w, 3, HUE.cover); if (w > 2) p.box(x + 1, y - up, w - 2, 1, "#dd7d6b"); }); });
}
export const brickAt = n => { const [x, y, w] = COURSES[Math.max(0, Math.min(BRICKS, n) - 1)]; return [x + w / 2, y]; };

/** A cake with a candle; the flame leans one way and the other. */
export function cake(p, lean) {
  const cream = "#fbeedb", pink = "#eda0ad";
  p.layer(() => p.round(43, 25, 21, 2, 1, HUE.steel, true));
  p.layer(() => {
    p.round(45, 15, 17, 10, 2, "#c98a5a");
    p.inside(() => { p.box(45, 14, 17, 4, pink); for (const [x, h] of [[46, 2], [50, 1], [53, 3], [57, 1], [60, 2]]) p.box(x, 18, 2, h, pink); p.box(45, 22, 17, 1, cream); });
  });
  p.layer(() => { p.box(52, 8, 3, 7, WHITE); p.box(52, 9, 3, 1, HUE.blue); p.box(52, 12, 3, 1, HUE.blue); });
  p.layer(() => { p.oval(53 + lean, 4, 1.4, 2.4, HUE.orange, true); });
  p.box(53 + lean, 4, 1, 2, HUE.gold);
}

/** A suitcase that has been places. */
export function suitcase(p) {
  p.layer(() => { p.round(50, 12, 8, 5, 1, "#6b4a35", true); p.cut(() => p.box(52, 14, 4, 3, WHITE)); });
  p.layer(() => { p.round(44, 16, 20, 12, 2, "#b57f4f"); p.inside(() => { p.box(47, 16, 2, 12, "#7d5638"); p.box(59, 16, 2, 12, "#7d5638"); }); });
  p.box(51, 19, 4, 3, HUE.blue); p.box(54, 22, 3, 3, HUE.gold);
}

/** A breath let out: a small cloud that drifts off and thins; `u` is 0..1 of the way. */
export function puff(p, u) {
  const x = 47 + Math.round(u * 8), y = 18 - Math.round(u * 6), n = [3, 3, 4, 5, 5, 4][Math.min(5, Math.floor(u * 6))];
  p.layer(() => { p.oval(x, y - 1, n, n - 1, WHITE, true); p.oval(x + n, y + 1, n - 1, n - 2, WHITE, true); p.oval(x - n, y + 1, n - 1.5, n - 2, WHITE, true); });
  if (u > 0.4) p.layer(() => p.oval(45, 21, 1.4, 1.4, WHITE, true));
}

/** A drop of sweat, its tip at (x, y). */
export function sweat(p, x, y) { p.layer(() => p.art(["..X..", ".XXX.", "XXXXX", "XXXXX", ".XXX."], x - 2, y, HUE.blue)); p.put(x - 1, y + 3, WHITE); }

/** "OK" in a speech bubble. */
export function okay(p) {
  bubble(p, 17, 13);
  p.art([".XX..X..X", "X..X.X.X.", "X..X.XX..", "X..X.X.X.", ".XX..X..X"], 47, 7, HUE.dark);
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
