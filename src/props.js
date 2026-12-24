/**
 * The things that show what he is doing: a bulb, a book, a terminal. Each is
 * drawn with a Pen to his right, around x 52, rows 3 to 28. What they stand for
 * and how they move is decided in scenes.js.
 */
import { PAPER, WHITE, shade } from "./pen.js";

const { max } = Math;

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
export function page(p) { p.layer(() => p.poly([[45, 7], [56, 7], [60, 11], [60, 28], [45, 28]], PAPER)); }

/** A sheet of it that is on its way somewhere, its corner at (x, y). `isNew`: it comes off the web. */
export function sheet(p, x, y, w, h, isNew = false) {
  p.layer(() => p.box(x, y, w, h, PAPER));
  if (isNew) { p.box(x + 4, y + 2, 3, 3, HUE.blue); p.art(["XXXXXXX", ".XXXXX.", "..XXX..", "...X..."], x + 2, y + 5, HUE.blue); }
  else { p.box(x + 2, y + 2, 7, 1, HUE.text); p.box(x + 2, y + 4, 5, 1, HUE.text); }
}

/** A page being turned over from the bottom up: where it curls, at row `y`. Below that is the next one. */
export function curl(p, y, x = 45, w = 16) {
  if (y > 27 || y < 8) return;
  p.layer(() => p.box(x, y - 1, w, 2, WHITE));
  p.box(x, y + 2, w, 1, "#e3d9c3");
}

/** A point `n` pixels from the first of two, on the way to the other. */
const towards = ([x, y], [tx, ty], n) => { const k = n / (Math.hypot(tx - x, ty - y) || 1); return [Math.round(x + (tx - x) * k), Math.round(y + (ty - y) * k)]; };

/** A magnifying glass; (x, y) is the middle of the lens, and the handle runs towards his hand. */
export function magnifier(p, [x, y], hand) {
  p.layer(() => p.line(towards([x, y], hand, 5.5), towards([x, y], hand, 11.5), 2, "#a5714d"));
  p.layer(() => { p.oval(x, y, 5, 5, "#7d8496", true); p.oval(x, y, 3, 3, HUE.glass, true); });
  p.box(x - 1, y - 2, 2, 1, WHITE);
}

/** A pencil with its point at `tip` and the other end towards his hand. It is always as long. */
export function pencil(p, tip, hand) {
  p.layer(() => { p.line(towards(tip, hand, 3), towards(tip, hand, 10), 3, HUE.folder); p.put(...towards(tip, hand, 1.4), "#f4dcb6"); });
  p.put(...tip, p.ink);
}

/** A window with a dark screen, 16 wide and 13 high from (45, 11), and the keyboard in front of it. `key` is the one that is down, or -1. */
export function terminal(p, key = -1) {
  p.layer(() => { p.round(43, 6, 20, 19, 2, HUE.screen, true); p.inside(() => p.box(43, 6, 20, 3, "#6c7690")); });
  p.put(45, 7, "#e88b77"); p.put(47, 7, "#efc463");
  p.layer(() => p.round(42, 27, 21, 4, 1, "#dfe2ea", true));
  for (let i = 0; i < 6; i++) p.box(44 + i * 3, 28, 2, 2, i === key ? HUE.mint : HUE.text);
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
    const y = 17 - Math.min(6, Math.floor(u * 3), Math.floor((THOUGHT_S - u) * 10));
    p.oval(53, y, 3, 3, HUE.gold, true);
    if (u > 2 && u < 3.3) for (const [dx, dy] of [[-5, 0], [5, 0], [0, -5], [-4, -4], [4, -4]]) p.put(53 + dx, y + dy, HUE.orange);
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

/** How far the mug has to go to be at his mouth. Who has his face low down gets it at his side, or it would be in front of his eyes. */
export const sipOf = ({ face: [x, y], edge, nudge }) => (y > 18 ? [edge - 46 - nudge, 0] : [x + 5 - 44 - nudge, y - 15]);

/** A mug of something hot, in colour `c` with `mark` on it. The steam above it goes round every 2 seconds, but not while he drinks. */
export function mug(p, c, mark, t, isDrunk = false) {
  if (!isDrunk) for (const [x, up] of [[48, 0], [53, 1]]) for (let i = 0; i < 7; i++) {
    const sway = Math.round(Math.sin((t / 2 + i / 7 + up / 2) * 2 * Math.PI));
    p.box(x + sway, 7 + i, 2, 1, i < 2 ? "#dfe2ea" : "#b9bfcd");
  }
  p.layer(() => { p.oval(59, 22, 3, 4, c, true); p.cut(() => p.oval(59, 22, 1, 2, c, true)); p.round(44, 16, 14, 14, 2, c); });
  p.box(45, 17, 12, 2, "#6b4a35");
  p.art(mark, 48, 21, p.ink);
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

/** A sign with a question mark on it, its top at `y`. He holds it by its left side, at x 44. */
export function board(p, y) {
  p.layer(() => p.round(44, y, 18, 17, 2, HUE.orange));
  p.art(["..XXXX..", ".XX..XX.", ".XX..XX.", ".....XX.", "....XX..", "...XX...", "...XX...", "........", "...XX...", "...XX..."], 49, y + 3, WHITE);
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
    p.layer(() => { p.round(46, 2, 7, 19, 3, WHITE, true); p.oval(49, 23, 5, 5, WHITE, true); });
    p.oval(49, 23, 3, 3, HUE.red, true);
    const h = Math.round(3 + level * 13);
    p.box(48, 21 - h, 3, h, HUE.red);
    for (const y of [6, 10, 14]) p.box(51, y, 2, 1, HUE.text);
  });
}

/** A cloud over his head, and what comes out of it. The rain goes round every 2 seconds. */
export function rainCloud(p, t) {
  const fall = 34, y = -4;
  for (const [i, x] of [6, 34, 13, 27, 2, 38, 20].entries()) p.box(x, y + Math.floor((t / 2 * fall * 2 + i * 10) % fall), 1, 3, HUE.blue);
  p.layer(() => { p.oval(13, y - 2, 5, 3, HUE.cloud); p.oval(22, y - 3, 7, 4, HUE.cloud); p.round(5, y - 3, 30, 6, 3, HUE.cloud); });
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

/** A parcel with tape round it. */
export function parcel(p) {
  p.layer(() => { p.round(45, 14, 17, 13, 1, "#c9925c"); p.box(52, 14, 3, 13, "#ecd2a4"); });
}

/** A cardboard box that stands open, its corner at (46, 16). A sheet at (x, y) that is on its way in goes behind its front. See parcel for the box when it is shut. */
export function openBox(p, x, y) {
  const card = "#c9925c";
  p.layer(() => { p.line([47, 15], [44, 11], 2, shade(card)); p.line([61, 15], [64, 11], 2, shade(card)); });
  if (x + 11 > 46 && y < 16) { p.layer(() => { p.box(max(x, 46), y, x + 11 - max(x, 46), 16 - y, PAPER); }); }
  p.layer(() => { p.round(46, 16, 17, 11, 1, card); p.box(46, 16, 17, 1, shade(card)); });
  p.box(50, 21, 5, 1, "#ecd2a4");
}

/** A rocket without its fire. */
function hull(p) {
  p.layer(() => { p.poly([[49, 13], [45, 19], [45, 22], [50, 19]], HUE.red); p.poly([[58, 13], [62, 19], [62, 22], [57, 19]], HUE.red); });
  p.layer(() => { p.poly([[53, 1], [54, 1], [58, 8], [58, 20], [49, 20], [49, 8]], "#f2f3f8"); p.inside(() => { p.box(48, 0, 12, 6, HUE.red); p.box(56, 6, 3, 15, "#cfd3e2"); }); });
  p.layer(() => p.oval(53, 11, 2, 2, HUE.blue, true));
  p.put(52, 10, WHITE);
}

/** A rocket that is about to go, and the button that sets it off. `dx` shakes it, `smoke` 0..1 is how far its smoke has spread, and `isDown`: the button is pressed. */
export function launch(p, dx, smoke, isDown) {
  p.at(2 + dx, 1, () => hull(p));
  const r = 1.5 + smoke * 1.5, out = 3 + smoke * 3;
  p.layer(() => { for (const [x, k] of [[55, 1], [55 - out, 0.9], [56 + out, 0.9]]) p.oval(Math.round(x), 26, r * k + 0.6, r * k, "#e8eaf2", true); });
  p.layer(() => p.box(41, isDown ? 25 : 23, 4, 4, HUE.red));
  p.layer(() => p.round(39, 26, 8, 5, 1, HUE.screen, true));
  p.box(40, 27, 6, 1, HUE.gold);
}

/** A rocket on its way up, and the air rushing past it. It goes round every 0.8 seconds. */
export function rocket(p, t) {
  const y = Math.round(Math.sin(t / 0.8 * 2 * Math.PI)), burn = Math.floor(t / 0.08) % 2, down = Math.floor(t / 0.8 * 28 + 1e-6);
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

/** Two pieces of a puzzle, the left one `gap` pixels away from where it fits the other. */
export function pieces(p, gap) {
  p.layer(() => { p.round(45 - gap, 9, 8, 13, 1, HUE.blue); p.cut(() => p.oval(52 - gap, 15, 2, 2, WHITE, true)); });
  p.layer(() => { p.round(54, 9, 8, 13, 1, HUE.orange); p.oval(52, 15, 1.6, 1.6, HUE.orange, true); });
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

/** The courses of a wall: where each of its bricks goes and how wide it is, the lowest first. */
const COURSES = [[44, 28, 6], [51, 28, 6], [44, 24, 3], [48, 24, 5], [54, 24, 3], [44, 20, 6], [51, 20, 6]];
export const BRICKS = COURSES.length;
/** Where the middle of the top of brick `i` ends up. */
export const brickAt = i => { const [x, y, w] = COURSES[Math.min(BRICKS - 1, i)]; return [x + (w >> 1), y]; };
/** Brick `i` of it, or one like that, with the middle of its top at (x, y). */
export function brick(p, i, x, y) {
  const w = COURSES[i][2], left = x - (w >> 1), high = Math.min(3, 31 - y);   // what is below the floor is not seen
  if (high > 0) p.layer(() => { p.box(left, y, w, high, HUE.cover); p.box(left + 1, y, w - 2, 1, "#dd7d6b"); });
}
/** The first `n` of them, each in its place, or `down` pixels below it. */
export function wall(p, n, down = 0) { for (let i = 0; i < n; i++) { const [x, y] = brickAt(i); brick(p, i, x, y + down); } }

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

/** A suitcase that has been places. It stands a little further off, clear of the hand that waves. */
export function suitcase(p) {
  p.layer(() => { p.round(54, 14, 8, 5, 1, "#6b4a35", true); p.cut(() => p.box(56, 16, 4, 3, WHITE)); });
  p.layer(() => { p.round(48, 18, 20, 12, 2, "#b57f4f"); p.inside(() => { p.box(51, 18, 2, 12, "#7d5638"); p.box(63, 18, 2, 12, "#7d5638"); }); });
  p.box(55, 21, 4, 3, HUE.blue); p.box(58, 24, 3, 3, HUE.gold);
}

/** A breath let out: a small cloud that grows, drifts off and thins; `u` is 0..1 of the way. */
export function puff(p, u) {
  const x = 46 + Math.round(u * 9), y = 18 - Math.round(u * 6), n = [1.6, 3, 4, 5, 5, 4, 3, 1.6][Math.min(7, Math.floor(u * 8))];
  p.layer(() => { p.oval(x, y - 1, n, max(1.4, n - 1), WHITE, true); if (n > 2) { p.oval(x + n, y + 1, n - 1, n - 2, WHITE, true); p.oval(x - n, y + 1, n - 1.5, n - 2, WHITE, true); } });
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

/** A folder with files in it; the one he has hold of sticks `out` pixels out. `kind` tells one file from the next. */
export function folder(p, out, kind) {
  p.layer(() => { p.round(44, 14, 9, 5, 1, HUE.folderBack, true); p.round(44, 16, 18, 14, 1, HUE.folderBack, true); });
  p.layer(() => p.box(50, 17, 10, 8, "#e9dfcb"));   // the others stay where they are
  p.layer(() => { p.box(45, 19 - out, 11, 12, PAPER); p.cut(() => p.box(40, 27, 30, 20, WHITE)); });
  p.box(48, 21 - out, 6, 1, kind); p.box(48, 23 - out, 4, 1, HUE.text); p.box(48, 25 - out, 6, 1, HUE.text);
  p.layer(() => p.round(43, 21, 20, 10, 2, HUE.folder));
}

export function gear(p, x, y, turn) {
  p.layer(() => {
    for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) {
      const far = Math.hypot(i, j), tooth = Math.cos((Math.atan2(j, i) - turn) * 8) > 0 ? 9.6 : 7;
      if (far <= tooth && far > 2.6) p.put(x + i, y + j, i + j > 6 ? "#8f94a8" : HUE.steel);
    }
  });
}

/** A plug, and the socket it goes into. `dx` is how far it is from it (negative, and 0 when it is in); `light` is the colour of the socket's lamp. */
export function plug(p, dx, light) {
  p.layer(() => { p.round(53, 7, 8, 17, 2, HUE.screen, true); });
  p.box(55, 10, 3, 2, light);
  p.box(53, 15, 3, 1, "#10131f"); p.box(53, 19, 3, 1, "#10131f");
  p.box(51 + dx, 15, 4, 1, p.ink); p.box(51 + dx, 19, 4, 1, p.ink);
  p.layer(() => p.round(44 + dx, 13, 7, 9, 2, HUE.orange));
}
/** Its cable: down from the plug, and over the floor to x `end`, which is behind him. `flow` 0..1: something comes through it, and is this far; -1 for nothing. */
export function cable(p, dx, end, flow) {
  const path = [];
  for (let y = 20; y <= 28; y++) path.push([47 + dx - Math.round((y - 20) / 8 * (dx + 1) + Math.sin((y - 20) / 8 * Math.PI)), y]);
  for (let x = path.at(-1)[0] - 1; x >= end; x--) path.push([x, 28]);
  p.layer(() => { for (const [x, y] of path) p.box(x, y, 2, 2, HUE.dark); });
  if (flow >= 0) for (const lag of [0, 0.5]) { const [x, y] = path[Math.floor(((flow + lag) % 1) * path.length)]; p.box(x - 1, y - 1, 4, 4, HUE.mint); }
}

export function clipboard(p) {
  p.layer(() => { p.round(44, 5, 18, 22, 2, "#a5714d", true); p.box(46, 8, 14, 17, PAPER); });
  p.layer(() => p.round(49, 3, 8, 4, 1, HUE.steel, true));
}
