/**
 * The second round: takes on the penguin and the plant, and fun guys. None of
 * these is in the app. They are drawn as those in next-guys.js are, and one
 * that is picked moves over in the same way, as two from here have: the classic
 * penguin and the sprout are in src/guys.js. The gopher and the mug were there
 * too for a while, and are back.
 */
import { PAPER, WHITE, mix, shade } from "../src/pen.js";
import { drawEyes, drawMouth } from "../src/wardrobe.js";
import { DARK, NEXT, arms, blush, cheer, feet, grin, limb, paws, step } from "./next-guys.js";

const { sin, cos, round, floor, abs, min, max, PI } = Math;
const TERRACOTTA = "#c9755a", LEAF = "#6fae6b", BARK = "#8a5f44", SKIN = "#eab991", EARTH = "#9c6d4c", COFFEE = "#5b3a2b", HUE = { pink: "#f39bb5", gold: "#f2c14e", blue: "#6aa3d8" };
/** -1, 0 or 1, in whole pixels; see src/guys.js. */
const sway = (time, isBusy) => [0, 1, 0, -1][floor(isBusy ? time / 2 : time) & 3];

/* ---- penguins ---- */

/** A penguin's beak, w pixels to either side, its top row at y. */
const beak = (p, y, c, mouth, w = 3) => {
  const low = shade(shade(c)), line = (at, half, h, colour) => p.box(20 - half, at, 2 * half + 1, h, colour);
  if (mouth === "open") { line(y + 2, w - 1, 2, p.ink); line(y + 4, w - 2, 1, low); } else line(y + 2, w - 1, 1, low);
  line(y, w - 1, 1, c); line(y + 1, w, 1, c);
  if (mouth === "smile" || mouth === "sad") for (const m of [-1, 1]) p.put(20 + m * (w + 1), y + (mouth === "sad" ? 2 : 0), low);
};
/** Big feet, flat on the ground. He taps one of them when he has nothing to do. */
const webbed = (p, c, pose, time, x = 7, w = 10) => {
  const tap = !pose.busy && !pose.hold && !pose.up && floor(time / 0.4) % 7 === 0 ? 1 : 0;
  p.layer(() => { for (const at of [x, 41 - x - w]) p.round(at, 28 - (at > 20 ? tap : 0), w, 4, 2, c); });
  for (const at of [x, 41 - x - w]) for (const toe of [3, w - 4]) p.box(at + toe, 30 - (at > 20 ? tap : 0), 1, 2, shade(shade(c)));
};
/** His flippers: at his sides, flapping when he cheers, and one of them out to whatever he needs. */
const flap = (p, pose, c, from, [x, y], time) => cheer(p, pose, c, from, [x, y + (floor(time * 5) % 2) * 3], 4);
const flippers = (p, pose, c, [x, y], long = 5.5) => {
  if (!pose.up && !pose.hold) p.layer(() => { for (const m of pose.reach ? [-1] : [-1, 1]) { p.oval(20 + m * (x - 20), y, 2, long, c, true); p.box(20 + m * (x - 19) - (m < 0 ? 0 : 1), y + long - 2, 2, 2, c); } }, true);
  if (pose.reach) limb(p, [x - 1, y - 1], pose.reach, c, 4);
};
const PENGUIN = { waist: 27, hat: [20, 5, 8, [11, 8]], face: [20, 13], book: [20, 24], nudge: -3, thought: "fish", mark: NEXT.penguin.mark, accent: "#f7a93c", eyes: "blocks" };
const minis = (coat, front) => (p, x, y, a, b) => { p.box(x - 1, y - 5, 3, 2, coat(a)); p.box(x - 3, y + 3, 2, 1, b); p.box(x + 2, y + 3, 2, 1, b); if (front) p.box(x - 4, y - 1, 1, 3, coat(a)); };
const black = a => mix(a, DARK, 0.74), snow = a => mix(a, WHITE, 0.92);

export const PENGUINS = Object.freeze({
  round: {
    ...PENGUIN, label: "Round", special: "Mostly belly", color: "sky", accent: "#f29a4a", hat: [20, 6, 9, [13, 9]],
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, coat = mix(a, DARK, 0.3);
      flap(p, pose, coat, [31, 19], [39, 11], time);
      p.layer(() => { p.oval(20, 18.5, 13.5 + w, 13, coat, false, 30); p.inside(() => { p.both(() => p.oval(14.5, 13.5, 5, 5, snow(a), true)); p.oval(20, 24, 10.5 + w, 9, snow(a), true); }); });
      p.at(...pose.head, () => {
        drawEyes(p, 20, 11, 4, eyes);
        blush(p, "#f4b3ae", 15, 7);
        beak(p, 14, b, pose.mouth, 2);
      });
      webbed(p, b, pose, time, 11, 7);
      flippers(p, pose, coat, [33, 21], 4);
    },
    hands: (p, a) => paws(p, mix(a, DARK, 0.3)),
    mini: minis(a => mix(a, DARK, 0.3), true),
  },

  emperor: {
    ...PENGUIN, label: "Emperor", special: "Dressed for the occasion", color: "gold", hat: [20, 4, 7, [10, 7]], face: [20, 11],
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 5 : 0, coat = mix("#2b3047", a, 0.12), front = mix(a, WHITE, 0.88);
      flap(p, pose, coat, [29, 18], [37, 7], time);
      p.layer(() => { p.round(9 - w, 13, 23 + 2 * w, 18, 8, coat); p.inside(() => { p.round(12 - w, 16, 17 + 2 * w, 18, 7, front, true); p.box(12, 16, 17, 2, mix(a, "#f7c545", 0.6)); p.box(14, 18, 13, 1, mix(a, "#fbe7a6", 0.7)); }); });
      p.at(...pose.head, () => {
        p.layer(() => { p.oval(20, 10.5, 9, 7.5, coat); p.inside(() => p.both(() => { p.oval(12.5, 13, 2, 4, mix(a, "#f7b52e", 0.6), true); })); }, true);
        drawEyes(p, 20, 8, 3, eyes, WHITE, true);
        beak(p, 12, b, pose.mouth, 3);
      });
      p.layer(() => p.round(18, 19 + max(0, pose.head[1]), 5, 3, 1, "#cf4a55", true)); p.both(() => p.box(15, 18 + max(0, pose.head[1]), 2, 5, "#cf4a55")); p.put(20, 20 + max(0, pose.head[1]), WHITE);   // a bow tie
      webbed(p, mix("#59627c", b, 0.3), pose, time, 10, 8);
      flippers(p, pose, coat, [32, 21], 6);
    },
    hands: (p, a) => paws(p, mix("#2b3047", a, 0.12)),
    mini: minis(() => "#2b3047", true),
  },

  chick: {
    ...PENGUIN, label: "Chick", special: "Still waiting for his real feathers", color: "silver", eyes: "big", accent: "#59627c", hat: [20, 5, 8, [12, 9]],
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, fluff = mix(a, WHITE, 0.18), cap = mix(a, DARK, 0.7);
      flap(p, pose, fluff, [29, 23], [36, 15], time);
      p.layer(() => {   // all down, and none of it lies flat
        p.oval(20, 23.5, 12 + w, 7.5, fluff, false, 30);
        for (let i = 0; i < 7; i++) p.both(() => p.put(7 - w + [1, 0, -1, 0, -1, 0, 1][i], 19 + i * 1.6, fluff));
        p.inside(() => { p.oval(20, 26, 8 + w, 6, mix(a, WHITE, 0.55), true); });
      });
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { p.line([19, 4], [17, 0], 1, cap); p.line([20, 4], [20, -1], 1, cap); p.line([21, 4], [24, 1], 1, cap); });
        p.layer(() => { p.oval(20, 12.5, 11.5, 9, cap); p.inside(() => { p.both(() => p.oval(15, 13.5, 4.8, 5.2, snow(a), true)); p.oval(20, 18, 6, 3, snow(a), true); }); }, true);
        drawEyes(p, 20, 12, 4, eyes);
        blush(p, "#f4b3ae", 16, 7);
        beak(p, 15, b, pose.mouth, 2);
      });
      webbed(p, b, pose, time, 11, 7);
      flippers(p, pose, fluff, [31, 23], 3.5);
    },
    hands: (p, a) => paws(p, mix(a, WHITE, 0.18)),
    mini: minis(a => mix(a, DARK, 0.7), false),
  },

  rockhopper: {
    ...PENGUIN, label: "Rockhopper", special: "Has opinions on tabs and spaces", color: "coral", accent: "#f07a4a", hat: [20, 5, 8, [11, 9]],
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, coat = black(a), gold = "#fbd64a", sad = pose.mood === "sad";
      flap(p, pose, coat, [29, 20], [38, 10], time);
      p.layer(() => { p.oval(20, 22.5, 12 + w, 8.5, coat, false, 30); p.inside(() => p.oval(20, 25, 8.5 + w, 8, snow(a), true)); });
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { for (const [x, tip, y] of [[14, 11, 0], [17, 15, -2], [20, 20, -3], [23, 25, -2], [26, 29, 0]]) p.poly([[x - 2, 7], [tip, y], [tip + 1, y], [x + 3, 7]], coat); });   // his hair stands up
        p.layer(() => { p.oval(20, 12.5, 10.5, 8.5, coat); p.inside(() => p.oval(20, 19.5, 6, 3, snow(a), true)); }, true);
        p.both(() => p.oval(15.5, 12, 2.8, 3, snow(a), true));
        drawEyes(p, 20, 11, 4, eyes);
        p.layer(() => p.both(() => { const lift = sad ? 4 : 0; p.line([17, 9 - (sad ? 1 : 0)], [11, 8 + lift / 2], 2, gold); p.line([11, 8 + lift / 2], [5, 5 + lift * 2], 1, gold); p.line([11, 9 + lift / 2], [6, 9 + lift * 1.6], 1, gold); }));   // what a pair of eyebrows
        beak(p, 15, b, pose.mouth, 3);
      });
      webbed(p, "#f2a0a0", pose, time, 9, 9);
      flippers(p, pose, coat, [31, 22]);
    },
    hands: (p, a) => paws(p, black(a)),
    mini(p, x, y, a) { for (const dx of [-2, 0, 2]) p.box(x + dx, y - 6, 1, 3, black(a)); p.box(x - 4, y - 3, 2, 1, "#fbd64a"); p.box(x + 3, y - 3, 2, 1, "#fbd64a"); },
  },

  hoodie: {
    ...PENGUIN, label: "Hoodie", special: "Does his best work at 3 a.m.", color: "violet", hat: [20, 4, 9, [13, 9]],
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, coat = mix("#262a40", a, 0.1), inner = shade(shade(shade(a)));
      cheer(p, pose, a, [29, 22], [37, 13], 5);
      if (pose.up) for (const m of [-1, 1]) p.box(20 + m * 17 - 1, 8, 3, 3, coat);
      p.layer(() => { p.oval(20, 23, 13 + w, 8, a, false, 30); p.inside(() => { p.box(0, 28, 41, 3, shade(a)); p.round(13, 23, 15, 8, 2, shade(a), true); p.round(14, 24, 13, 8, 2, mix(a, WHITE, 0.12), true); }); });
      p.at(...pose.head, () => {
        p.layer(() => { if (bare) p.poly([[14, 5], [19, -1], [22, -1], [27, 5]], a); p.oval(20, 12, 12.5, 10, a); }, true);
        p.layer(() => { p.oval(20, 13, 9, 7.5, coat); p.inside(() => { p.both(() => p.oval(16, 13, 3.2, 4, snow(a), true)); p.oval(20, 18, 6, 3.4, snow(a), true); }); });
        p.both(() => { p.put(12, 7, inner); p.box(11, 8, 1, 2, inner); });
        drawEyes(p, 20, 11, 3, eyes);
        beak(p, 15, b, pose.mouth, 3);
        for (const [x, long] of [[16, 5], [24, 4]]) { p.box(x, 21, 1, long, WHITE); p.box(x, 21 + long, 1, 1, inner); }   // drawstrings
      });
      webbed(p, b, pose, time, 9, 9);
      if (!pose.up && !pose.hold) p.layer(() => { for (const m of pose.reach ? [-1] : [-1, 1]) { p.oval(20 + m * 12, 23, 2, 4, a, true); p.box(20 + m * 12 - 1, 26, 3, 2, coat); } }, true);
      if (pose.reach) { limb(p, [31, 22], pose.reach, a, 4); p.box(pose.reach[0] - 1, pose.reach[1] - 1, 3, 3, coat); }
    },
    hands: (p, a) => paws(p, a),
    mini(p, x, y, a, b) { p.oval(x, y - 1, 4, 5, a, true); p.box(x - 3, y + 4, 2, 1, b); p.box(x + 2, y + 4, 2, 1, b); },
  },
});

/* ---- plants ---- */

/** A flowerpot whose rim starts at row y; `half` is half as wide as the rim. */
const potted = (p, c, y, half) => {
  p.layer(() => { p.poly([[22 - half, y + 3], [19 + half, y + 3], [17 + half, 32], [24 - half, 32]], c); p.inside(() => { p.box(14 + half, y + 3, 9, 14, shade(c)); }); });
  p.layer(() => { p.round(20 - half, y, 2 * half + 1, 4, 1, c); p.inside(() => p.box(20 - half, y, 2 * half - 1, 1, mix(c, WHITE, 0.25))); });
};
/** Leaves for hands: held out to the sides, thrown up, or one of them reaching. */
const leafy = (p, pose, c, [x, y]) => {
  const leaf = (m, tx, ty) => p.layer(() => { p.line([20 + m * (x - 20), y], [20 + m * (tx - 20), ty], 1, shade(c)); p.oval(20 + m * (tx - 20), ty, 2.8, 1.8, c); });
  if (pose.up) { leaf(1, x + 9, y - 10); leaf(-1, x + 9, y - 10); } else if (!pose.hold) { leaf(-1, x + 6, y - 2); if (!pose.reach) leaf(1, x + 6, y - 2); }
  if (pose.reach) p.layer(() => { p.line([x, y], pose.reach, 2, shade(c)); p.oval(...pose.reach, 2.6, 2, c); });
};
const leaves = c => p => { for (const x of [8, 32]) p.layer(() => p.oval(x, 29, 2.8, 2, c)); };
const PLANT = { waist: 28, thought: "sun", mark: NEXT.sprout.mark, nudge: -3, book: [20, 26] };

export const PLANTS = Object.freeze({
  flytrap: {
    ...PLANT, label: "Flytrap", special: "Eats bugs", color: "moss", eyes: "blocks", accent: "#e8688a", hat: [20, 4, 9, [13, 7]], face: [20, 10], thought: "fly", mark: ["XXXXXXX", "X.X.X.X", ".......", ".X.X.X.", "XXXXXXX", "...X..."],   // a trap
    draw(p, { a, b, eyes, pose }) {
      const w = pose.stuffed ? 4 : 0, [hx, hy] = pose.head, open = pose.mouth === "open", sad = pose.mouth === "sad" || pose.mood === "sad";
      if (pose.up) leafy(p, pose, a, [27, 23]);
      p.layer(() => p.line([20, 25], [20 + hx, 18 + hy], 3, shade(a)));
      potted(p, TERRACOTTA, 23, 9 + w / 2);
      if (!pose.up) leafy(p, pose, a, [28, 23]);
      p.at(hx, hy, () => {
        const tooth = (x, y, d) => { p.box(x, y, 2, 1, PAPER); p.put(x + (x < 20 ? 0 : 1), y + d, PAPER); };
        if (open) {
          p.layer(() => { p.oval(20, 15, 11 + w, 6, a); p.inside(() => p.oval(20, 13, 9.5 + w, 5.5, b, true)); });
          p.layer(() => p.oval(20, 6, 12.5 + w, 6.5, a, false, 9));
          for (let x = 10 - w; x <= 30 + w; x += 4) tooth(x - (x > 20 ? 1 : 0), 10, 1);
          for (let x = 13; x <= 27; x += 4) tooth(x - (x > 20 ? 1 : 0), 17, -1);
        } else {
          p.layer(() => p.oval(20, 10, 13 + w, 9, a));
          const y = 13, end = sad ? 1 : pose.mouth === "flat" ? 0 : -1;
          p.box(9 - w, y, 23 + 2 * w, 1, p.ink); for (const m of [-1, 1]) p.box(20 + m * (12 + w), y + end, 1, 1, p.ink);
          for (let x = 11 - w; x <= 29 + w; x += 6) { p.box(x, y + 1, 1, 2, PAPER); p.box(x + 3 > 30 + w ? x : x + 3, y - 1, 1, 1, PAPER); }
        }
        drawEyes(p, 20, 6 - (open ? 2 : 0), 5, eyes);
        p.both(() => { p.put(12, 4, mix(a, WHITE, 0.5)); p.put(15, 2, mix(a, WHITE, 0.5)); });
      });
    },
    hands: (p, a) => leaves(a)(p),
    mini(p, x, y, a, b) { p.oval(x, y - 3, 4, 3, a, true); p.box(x - 3, y - 1, 7, 1, b); },
  },

  sunflower: {
    ...PLANT, label: "Sunflower", special: "Looks on the bright side", color: "gold", eyes: "happy", accent: "#d39a5a", hat: [20, 5, 7, [11, 8]], face: [20, 12],
    draw(p, { a, b, bare, eyes, pose }) {
      const w = pose.stuffed ? 3 : 0, [hx, hy] = pose.head, sad = pose.mood === "sad", far = sad ? 8 : 9.5;
      if (pose.up) leafy(p, pose, LEAF, [25, 23]);
      p.layer(() => p.line([20, 25], [20 + hx, 18 + hy], 2, shade(LEAF)));
      potted(p, TERRACOTTA, 24, 9 + w);
      if (!pose.up) leafy(p, pose, LEAF, [27, 24]);
      p.at(hx, hy, () => {
        const petals = (turn, c, r) => p.layer(() => { for (let i = 0; i < 9; i++) { const u = (i + turn) / 9 * 2 * PI - PI / 2, y = sin(u); if (bare || y > -0.6) p.oval(20 + cos(u) * (far + w), 11 + y * far + (sad ? 1.5 : 0), r, r, c); } });
        petals(0.5, shade(a), 2.6); petals(0, a, 2.8);
        p.layer(() => { p.oval(20, 11.5, 8 + w, 7.5, b); p.inside(() => { for (const [x, y] of [[14, 7], [18, 5], [23, 5], [26, 8], [13, 15], [27, 15]]) p.put(x, y, shade(shade(b))); }); });
        drawEyes(p, 20, 9, 4, eyes);
        blush(p, "#e8896a", 13, 6);
        drawMouth(p, 20, 14, pose.mouth);
      });
    },
    hands: leaves(LEAF),
    mini(p, x, y, a) { for (let i = 0; i < 8; i++) p.oval(x + cos(i * PI / 4) * 3.2, y - 1 + sin(i * PI / 4) * 3.6, 1, 1, a, true); },
  },

  bonsai: {
    ...PLANT, label: "Bonsai", special: "Pruned every single day", color: "coral", eyes: "closed", accent: "#5b7fa8", hat: [20, 5, 9, [13, 8]], face: [20, 11],
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 3 : 0, bloom = mix(a, WHITE, 0.25), light = mix(a, WHITE, 0.6), [hx, hy] = pose.head;
      p.layer(() => { p.line([16, 27], [18, 23], 4, BARK); p.line([18, 23], [23, 20], 4, BARK); p.line([23, 20], [20 + hx, 15 + hy], 4, BARK); p.box(13, 26, 12, 1, BARK); });
      if (!pose.up && !pose.reach) p.layer(() => { p.line([24, 21], [31, 19], 1, BARK); });
      p.layer(() => { p.round(8 - w, 26, 25 + 2 * w, 5, 1, b); p.box(11, 31, 4, 1, b); p.box(26, 31, 4, 1, b); p.inside(() => p.box(0, 27, 40, 1, mix(b, WHITE, 0.3))); });
      if (!pose.busy && !pose.up) { const n = floor(time) % 4; p.box(6 - n % 2, 19 + n * 3, 2, 1, a); }   // one petal, on its way down
      p.at(hx, hy, () => {
        p.layer(() => {
          if (pose.up) p.both(() => p.oval(6, 6, 4.5, 3.8, bloom)); else { p.oval(8 - w, 14, 4.8, 3.8, bloom); if (!pose.reach) p.oval(32 + w, 13, 4.8, 3.8, bloom); }
          p.oval(20, 6, 9, 5, bloom); p.oval(20, 11.5, 12 + w, 7, bloom);
          p.inside(() => { for (const [x, y] of [[13, 5], [18, 3], [25, 4], [29, 9], [10, 11], [30, 15], [6, 13], [33, 12], [15, 17], [24, 17]]) { p.box(x - 1, y, 3, 1, light); p.box(x, y - 1, 1, 3, light); } });
        });
        drawEyes(p, 20, 9, 5, eyes);
        blush(p, mix(a, "#d9486a", 0.35), 12, 8);
        drawMouth(p, 20, 13, pose.mouth);
      });
      if (pose.reach) { limb(p, [24, 21], pose.reach, BARK, 2); p.layer(() => p.oval(...pose.reach, 2.8, 2.2, bloom)); }
    },
    hands: (p, a) => leaves(mix(a, WHITE, 0.25))(p),
    mini(p, x, y, a) { p.oval(x - 2, y - 4, 2, 2, mix(a, WHITE, 0.3), true); p.oval(x + 2, y - 4, 2, 2, mix(a, WHITE, 0.3), true); p.oval(x, y - 5, 2, 2, mix(a, WHITE, 0.3), true); },
  },

  shaggy: {
    ...PLANT, label: "Shaggy", special: "Needs a haircut", color: "sky", eyes: "big", accent: "#7dbb6c", hat: [20, 12, 9, [14, 9]], face: [20, 22], book: [20, 28], nudge: -4,
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 3 : 0, sway = round(sin(time * 1.7) * 0.8), sad = pose.mood === "sad", wild = pose.up ? -3 : sad ? 3 : 0;
      cheer(p, pose, a, [30, 24], [38, 17]);
      p.at(...pose.head, () => {
        p.layer(() => { p.round(9 - w, 16, 23 + 2 * w, 16 - pose.head[1], 5, a); p.inside(() => p.box(11 - w, 20, 1, 5, mix(a, WHITE, 0.4))); });
        p.layer(() => p.round(7 - w, 14, 27 + 2 * w, 4, 1, a));
        const strand = (k, c) => {   // up, over, and down again
          const top = [20 + k * 2.5, 2 + abs(k) * 0.8 + max(0, wild)], end = [20 + k * 4.4 + sway, 9 + abs(k) * 2.4 + wild];
          p.line([20 + k, 14], top, 2, c); p.line(top, [(top[0] + end[0]) / 2 + Math.sign(k), top[1] + 1], 2, c); p.line([(top[0] + end[0]) / 2 + Math.sign(k), top[1] + 1], end, 2, c);
        };
        const shown = ks => ks.filter(k => bare || abs(k) > 2.4);
        for (const k of shown([-4, 4, -2.7, 2.7, -1.4, 1.4])) p.layer(() => strand(k, shade(b)));
        for (const k of shown([-3.3, 3.3, -2, 2, -0.6, 0.6])) p.layer(() => strand(k, mix(b, "#e9f5b8", 0.25)));
        p.at(0, pose.hold ? -2 : 0, () => {
          drawEyes(p, 20, 21, 4, eyes);
          blush(p, "#f2b0a6", 24, 8);
          drawMouth(p, 20, pose.hold ? 24 : 25, pose.mouth);
        });
      });
      arms(p, pose, a, [32, 25]);
    },
    hands: (p, a) => paws(p, a, 30),
    mini(p, x, y, a, b) { p.box(x - 4, y - 5, 2, 3, b); p.box(x - 2, y - 7, 2, 4, b); p.box(x + 1, y - 7, 2, 4, b); p.box(x + 3, y - 5, 2, 3, b); },
  },

  cactus: {
    ...PLANT, label: "Cactus", special: "Fine without you for weeks", color: "mint", eyes: "glasses", accent: "#f08aa5", hat: [20, 5, 7, [9, 8]], face: [20, 12],
    draw(p, { a, b, bare, eyes, pose }) {
      const w = pose.stuffed ? 4 : 0, spine = mix(a, WHITE, 0.75), body = mix(a, "#3f8f62", 0.4);
      const arm = (m, rise) => p.layer(() => { p.line([20 + m * 7, 18], [20 + m * 14, 18 - (rise > 9 ? 2 : 0)], 4, body); p.line([20 + m * 14, 18], [20 + m * 14, 18 - rise], 4, body); });
      if (!pose.hold) { arm(-1, pose.up ? 14 : pose.mood === "sad" ? 1 : 6); if (!pose.reach) arm(1, pose.up ? 14 : pose.mood === "sad" ? 1 : 8); }
      p.at(...pose.head, () => {
        p.layer(() => { p.round(12 - w, 3, 17 + 2 * w, 24, 8, body); p.inside(() => { for (const x of [14 - w, 20, 26 + w]) p.box(x, 4, 1, 4, shade(body)); for (const x of [14 - w, 26 + w]) p.box(x, 19, 1, 6, shade(body)); }); }, true);
        if (bare) { p.layer(() => { for (const [x, y] of [[-3, 0], [3, 0], [0, -2], [-2, 2], [2, 2]]) p.oval(24 + x, 3 + y, 1.6, 1.6, b, true); }); p.box(23, 2, 3, 2, "#f7d14e"); }
        for (const [x, y] of [[16, 6], [13 - w, 16], [27 + w, 17], [17, 21], [23, 20], [28 + w, 10]]) p.put(x, y, spine);
        drawEyes(p, 20, 10, 4, eyes);
        drawMouth(p, 20, 16, pose.mouth);
      });
      potted(p, TERRACOTTA, 24, 9 + w);
      if (pose.reach) limb(p, [27, 18], pose.reach, body, 4);
    },
    hands: (p, a) => paws(p, mix(a, "#3f8f62", 0.4), 28),
    mini(p, x, y, a, b) { p.oval(x, y - 3, 2.6, 4, a, true); p.box(x - 5 + 1, y - 2, 1, 3, a); p.box(x + 4, y - 2, 1, 3, a); p.box(x, y - 8, 2, 1, b); },
  },
});

/* ---- fun guys ---- */

const beardOf = (p, points, c) => p.layer(() => p.curve(points, c), true);

export const FUN = Object.freeze({
  whale: {
    label: "Whale", special: "Ships it all in containers", color: "sky", eyes: "blocks", accent: "#e8836f", floats: true, hat: [28, 15, 6, [9, 7]], face: [25, 21], book: [24, 27], nudge: 0,
    thought: "stack", mark: [".XX.XX.", ".XX.XX.", ".......", "X.XXXX.", "XXXXXXX", ".XXXXX."],   // a whale and what he carries
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 2 : 0, sway = pose.busy ? 0 : round(sin(step(time))), hop = pose.up ? 2 + floor(time * 5) % 2 : 0;
      p.layer(() => p.curve([[9, 26], [2, 22], [1, 14], [-3, 9 + sway], [0, 7 + sway], [3, 10 + sway], [6, 7 + sway], [9, 9 + sway], [5, 15], [10, 19]], a));   // tail
      for (const [x, y, c] of [[10, 9, b], [16, 9, "#f2cf5b"], [22, 9, "#7bbd8a"], [13, 4, "#a48ad6"], [19, 4, "#ee9a4c"]]) p.at(0, -(y < 9 ? hop * 2 : hop), () => p.layer(() => { p.box(x, y, 5, 4, c); p.box(x + 1, y, 1, 4, shade(c)); p.box(x + 3, y, 1, 4, shade(c)); }));
      p.at(...pose.head, () => {
        if (pose.up && bare) p.layer(() => { p.box(32, 5, 1, 9, "#9fd4ee"); p.oval(30, 4, 1.6, 1.4, "#9fd4ee", true); p.oval(35, 4, 1.6, 1.4, "#9fd4ee", true); });
        p.layer(() => {
          p.oval(20, 22, 15 + w, 9 + w / 2, a); p.inside(() => { p.oval(24, 31, 14 + w, 6, mix(a, WHITE, 0.72), true); for (const x of [16, 20, 24, 28]) p.box(x, 28, 1, 4, mix(a, WHITE, 0.4)); });
        });
        drawEyes(p, 25, 18, 4, eyes);
        for (const x of [18, 31]) p.box(x, 22, 3, 1, "#f2b0b8");
        drawMouth(p, 25, 22, pose.mouth);
      });
      if (!pose.hold) p.layer(() => p.curve([[11, 24], [15, 25], [16, 29], [12, 31], [9, 28]], shade(a), true), true);
      if (pose.reach) limb(p, [32, 27], pose.reach, a, 4);
    },
    hands(p, a) { for (const x of [11, 37]) p.layer(() => p.oval(x, 31, 2, 2.2, a, true)); },
    mini(p, x, y, a, b) { p.box(x - 3, y - 6, 3, 3, b); p.box(x + 1, y - 6, 3, 3, "#f2cf5b"); },
  },

  daemon: {
    label: "Daemon", special: "Runs in the background", color: "coral", eyes: "blocks", accent: "#fbe7c6", waist: 27, hat: [20, 6, 8, [12, 8]], face: [20, 14], book: [20, 24], nudge: -4,
    thought: "flame", mark: ["X.X.X..", "X.X.X..", "XXXXX..", "..X....", "..X....", "..X...."],   // his fork
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 6 : 0, sway = round(sin(time * 1.7)), red = mix(a, "#d8323c", 0.35), lift = pose.mood === "sad" ? 5 : 0;
      cheer(p, pose, red, [28, 24], [36, 16]);
      p.layer(() => { p.line([13, 29], [6, 29], 1, red); p.line([6, 29], [3 + sway, 22 + lift], 1, red); p.poly([[3 + sway, 15 + lift], [0 + sway, 20 + lift], [7 + sway, 20 + lift]], red); p.box(2 + sway, 20 + lift, 3, 2, red); });   // tail
      p.layer(() => { p.oval(20, 25, 8.5 + w, 6.5, red); p.inside(() => p.oval(20, 28, 5 + w, 5, mix(red, b, 0.65), true)); });
      feet(p, red, 11, 7);
      p.at(...pose.head, () => {
        p.layer(() => p.both(() => p.poly([[9, 8], [7, 3], [8, -2], [10, -2], [11, 2], [15, 6]], b)));   // horns
        p.layer(() => { p.both(() => p.poly([[10, 11], [2, 8], [3, 11], [9, 18]], red)); });
        p.layer(() => { p.oval(20, 13.5, 11.5, 8.5, red); }, true);
        drawEyes(p, 20, 12, 5, eyes);
        if (eyes.style !== "glasses" && !eyes.mood) p.both(() => { p.box(12, 9, 2, 1, p.ink); p.box(14, 10, 2, 1, p.ink); });   // up to something
        grin(p, 20, 17, 5, pose.mouth);
        if (pose.mouth !== "sad") for (const x of [17, 23]) p.box(x, pose.mouth === "open" ? 17 : 19, 1, 2, WHITE);
      });
      arms(p, pose, red, [28, 26]);
    },
    hands: (p, a) => paws(p, mix(a, "#d8323c", 0.35)),
    mini(p, x, y, a, b) { p.box(x - 3, y - 6, 1, 3, b); p.box(x + 3, y - 6, 1, 3, b); },
  },

  wizard: {
    label: "Wizard", special: "Helps you install things", color: "violet", eyes: "blocks", accent: "#f7d14e", waist: 27, hat: [20, 7, 8, [11, 7]], face: [20, 13], book: [20, 25], nudge: -4,
    thought: "potion", mark: ["...X...", "...X...", "XXXXXXX", "..XXX..", ".XX.XX.", ".X...X."],   // a star
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 5 : 0, robe = mix(a, "#4b3aa0", 0.35), hair = mix(a, WHITE, 0.88);
      cheer(p, pose, robe, [28, 23], [36, 14], 4);
      if (pose.up) for (const [i, [x, y]] of [[2, 6], [38, 4], [6, 1]].entries()) { const n = (floor(time * 4) + i) % 2; p.box(x - n, y, 2 * n + 1, 1, b); p.box(x, y - n, 1, 2 * n + 1, b); }
      p.layer(() => { p.poly([[14 - w, 18], [27 + w, 18], [32 + w, 32], [9 - w, 32]], robe); p.inside(() => { p.box(0, 30, 41, 2, b); p.box(28 + w, 18, 6, 12, shade(robe)); }); });
      p.at(...pose.head, () => {
        p.layer(() => p.oval(20, 12, 9, 7, SKIN));
        beardOf(p, [[10, 11], [13, 16], [20, 17], [27, 16], [30, 11], [30, 19], [25, 26], [20, 30], [15, 26], [10, 19]], hair);
        p.both(() => p.box(14, 8, 4, 1, hair));
        drawEyes(p, 20, 10, 4, eyes);
        p.oval(20, 14, 1.6, 1.3, "#e09a78", true);
        p.box(15, 16, 5, 1, WHITE); p.box(21, 16, 5, 1, WHITE);
        if (pose.mouth !== "none") drawMouth(p, 20, 18, pose.mouth);
        if (bare) {
          p.layer(() => { p.curve([[11, 7], [15, 0], [20, -5], [27, -4], [28, -1], [24, -1], [27, 3], [29, 7]], robe); p.inside(() => { p.box(0, 4, 41, 2, b); p.put(17, 0, b); p.box(20, -2, 1, 3, b); p.box(19, -1, 3, 1, b); }); });
          p.layer(() => p.oval(20, 7, 13, 1.2, robe));
        }
      });
      if (!pose.up && !pose.hold) p.layer(() => { for (const m of pose.reach ? [-1] : [-1, 1]) { p.oval(20 + m * 10, 23, 2.4, 3.4, robe, true); p.box(20 + m * 10 - 1, 26, 3, 2, SKIN); } }, true);
      if (pose.reach) { limb(p, [28, 23], pose.reach, robe, 4); p.box(pose.reach[0] - 1, pose.reach[1] - 1, 3, 3, SKIN); }
    },
    hands: p => paws(p, SKIN, 28),
    mini(p, x, y, a, b) { p.poly([[x - 3, y - 3], [x, y - 8], [x + 1, y - 8], [x + 4, y - 3]], mix(a, "#4b3aa0", 0.35)); p.put(x, y - 5, b); },
  },

  gnome: {
    label: "Gnome", special: "Looks after your desktop", color: "coral", eyes: "blocks", accent: "#5f86b8", waist: 27, hat: [20, 10, 9, [11, 6]], face: [20, 15], book: [20, 25], nudge: -4,
    thought: "toadstool", mark: ["....X..", "...XX..", "..XXX..", ".XXXXX.", "XXXXXXX", ".X.X.X."],   // his hat
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, sway = round(sin(time * 1.7) * 0.7), felt = mix(a, "#d63a3a", 0.3), hair = "#f4f0ea";
      cheer(p, pose, b, [30, 23], [37, 15], 4);
      feet(p, "#6b4a3c", 10, 8);
      p.layer(() => p.oval(20, 24, 11 + w, 6, b, false, 29));
      p.at(...pose.head, () => {
        p.layer(() => p.oval(20, 14, 10, 6, SKIN));
        beardOf(p, [[8, 15], [14, 18], [20, 18], [26, 18], [32, 15], [32 + w / 2, 21], [27, 27], [20, 31 - max(0, pose.head[1])], [13, 27], [8 - w / 2, 21]], hair);
        for (const [x, y] of [[14, 22], [26, 22], [17, 26], [23, 26]]) p.box(x, y, 1, 2, "#d9d2c8");
        drawEyes(p, 20, 12, 5, eyes);
        blush(p, "#e89a86", 15, 8);
        p.layer(() => p.oval(20, 16, 2.4, 1.9, "#e59a80"), true);
        drawMouth(p, 20, 20, pose.mouth);
        if (bare) p.layer(() => {
          p.curve([[7, 11], [10, 5], [14, -1], [20, -5], [27 + sway, -4], [31 + sway, 1], [29 + sway, 3], [25, 0], [28, 5], [33, 11], [20, 9]], felt);
          p.inside(() => { p.box(14, 5, 3, 3, mix(felt, WHITE, 0.3)); p.box(23, 2, 1, 5, shade(shade(felt))); });
        });
        if (bare) p.layer(() => p.oval(31 + sway, 4, 1.6, 1.6, "#f7d14e", true));   // a bell
      });
      arms(p, pose, b, [31, 24], 2, 3);
    },
    hands: p => paws(p, "#5f86b8", 28),
    mini(p, x, y, a) { p.poly([[x - 4, y - 2], [x + 1, y - 8], [x + 2, y - 8], [x + 5, y - 2]], mix(a, "#d63a3a", 0.3)); },
  },

  ninja: {
    label: "Ninja", special: "You will never see him commit", color: "silver", eyes: "blocks", accent: "#d9485a", waist: 27, hat: [20, 5, 8, [11, 8]], face: [20, 12], book: [20, 24], nudge: -4,
    thought: "shuriken", mark: ["X.....X", ".X...X.", "..X.X..", "...X...", ".XX.XX.", "XX...XX"],   // two swords
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 5 : 0, suit = mix(a, "#1c1b33", 0.72), fold = mix(a, "#1c1b33", 0.5), wind = round(sin(step(time, pose.busy)));
      cheer(p, pose, suit, [28, 23], [36, 14], 4);
      p.layer(() => p.line([11, 22], [4, 8], 2, "#59627c")); p.layer(() => p.line([4, 13], [9, 11], 1, "#f2cf5b"));   // his sword
      p.layer(() => { p.round(12 - w, 19, 17 + 2 * w, 11, 4, suit); p.inside(() => { p.box(0, 25, 41, 2, b); p.line([13, 20], [23, 25], 1, fold); }); });
      feet(p, suit, 11, 7);
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { p.line([10, 6], [3, 4 + wind], 2, b); p.line([10, 7], [4, 9 - wind], 2, b); });   // the ends of his band
        p.layer(() => { p.oval(20, 12, 11, 9, suit); p.inside(() => { if (bare) p.box(0, 5, 41, 2, b); p.round(11, 9, 19, 6, 2, SKIN, true); }); }, true);
        if (eyes.style !== "glasses") p.both(() => p.box(14, 9, 3, 1, mix(SKIN, DARK, 0.7)));
        drawEyes(p, 20, 11, 4, eyes);
        // His mouth is behind the mask, and still you can tell.
        const at = { smile: [[-3, 17], [3, 17], [-2, 18], [2, 18], [-1, 18], [0, 18], [1, 18]], flat: [[-2, 18], [-1, 18], [0, 18], [1, 18], [2, 18]], sad: [[-2, 18], [2, 18], [-1, 17], [0, 17], [1, 17]], open: [[-1, 17], [0, 17], [1, 17], [-1, 18], [1, 18], [-1, 19], [0, 19], [1, 19]] }[pose.mouth || "smile"] || [];
        for (const [x, y] of at) p.put(20 + x, y, mix(a, "#1c1b33", 0.3));
      });
      arms(p, pose, suit, [29, 24], 2, 3);
    },
    hands: (p, a) => paws(p, mix(a, "#1c1b33", 0.72)),
    mini(p, x, y, a, b) { p.box(x - 3, y - 4, 7, 1, b); p.box(x - 5 + 1, y - 5, 1, 1, b); },
  },

  pirate: {
    label: "Pirate", special: "Fluent in R", color: "sky", eyes: "blocks", accent: "#a5522f", waist: 27, hat: [20, 6, 9, [11, 8]], face: [20, 13], book: [20, 24], nudge: -4,
    thought: "map", mark: ["..XXX..", ".X.X.X.", ".XXXXX.", "..X.X..", "X.....X", ".XX.XX."],   // skull and bones
    draw(p, { a, b, bare, eyes, pose }) {
      const w = pose.stuffed ? 6 : 0, coat = mix(a, "#23345f", 0.5), felt = "#33304a", skin = "#c98a62", steel = "#c3c8d6";
      cheer(p, pose, coat, [28, 23], [36, 14], 4);
      if (pose.up) p.layer(() => p.art([".XX.", "X..X", "...X", ".XX."], 2, 7, steel));
      feet(p, "#4a3440", 11, 7);
      p.layer(() => { p.round(12 - w, 19, 17 + 2 * w, 11, 3, coat); p.inside(() => { p.box(16 - w / 2, 19, 9 + w, 11, WHITE); for (const y of [21, 24, 27]) p.box(16 - w / 2, y, 9 + w, 1, "#d9485a"); p.box(0, 28, 41, 2, "#4a3440"); p.box(19, 28, 3, 2, "#f2cf5b"); }); });
      p.at(...pose.head, () => {
        p.layer(() => { p.oval(20, 13, 10, 8.5, skin); }, true);
        beardOf(p, [[10, 13], [13, 17], [20, 16], [27, 17], [30, 13], [30, 18], [26, 23], [20, 25], [14, 23], [10, 18]], b);
        drawEyes(p, 20, 11, 4, eyes);
        p.line([11, 9], [13, 10], 1, DARK); p.line([18, 10], [28, 6], 1, DARK); p.round(13, 10, 6, 5, 2, DARK, true);   // his patch
        p.oval(20, 15, 1.5, 1.2, shade(skin), true);
        drawMouth(p, 20, 18, pose.mouth);
        if (pose.mouth !== "sad" && pose.mouth !== "none") p.put(21, pose.mouth === "open" ? 18 : 20, "#f7d14e");
        p.box(30, 16, 1, 2, "#f7d14e");   // an earring
        if (bare) {
          p.layer(() => { p.curve([[4, 8], [6, 3], [13, 1], [20, -4], [27, 1], [34, 3], [36, 8], [28, 6], [20, 5], [12, 6]], felt); p.box(9, 5, 23, 2, felt); });
          p.art([".XXX.", "XXXXX", "X.X.X", ".XXX."], 18, 0, WHITE);
        }
      });
      if (!pose.up && !pose.hold) {
        p.layer(() => { p.oval(11 - w / 2, 23, 2, 3, coat, true); if (!pose.reach) p.oval(29 + w / 2, 23, 2, 3.4, coat, true); }, true);
        p.layer(() => p.art(["..X", "..X", "X.X", ".X."], 9 - w / 2, 26, steel));
      }
      if (pose.reach) { limb(p, [28, 23], pose.reach, coat, 4); p.box(pose.reach[0] - 1, pose.reach[1] - 1, 3, 3, skin); }
    },
    hands: p => paws(p, "#c98a62"),
    mini(p, x, y) { p.poly([[x - 4, y - 3], [x - 2, y - 7], [x + 3, y - 7], [x + 5, y - 3]], "#33304a"); p.box(x, y - 6, 1, 2, WHITE); },
  },

  zombie: {
    label: "Zombie", special: "The process nobody could kill", color: "moss", eyes: "white", accent: "#8a76b8", waist: 27, hat: [20, 5, 9, [12, 9]], face: [20, 13], book: [20, 24], nudge: -4,
    thought: "brain", mark: [".XX....", "XXXX...", "XXXXXX.", ".XXXXXX", "...XXXX", "....XX."],   // a brain, or a bean
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 6 : 0, skin = mix(a, "#8fb89a", 0.3), dark = mix(a, DARK, 0.68), lean = !pose.busy && !pose.up && floor(time) % 4 === 1 ? 1 : 0;
      cheer(p, pose, skin, [28, 23], [36, 13], 4);
      p.layer(() => { p.round(13, 28, 6, 4, 1, "#59506e"); p.round(22, 28, 6, 4, 1, skin); });
      p.layer(() => { p.round(12 - w, 20, 17 + 2 * w, 9, 3, b); p.inside(() => { for (const x of [13, 17, 22, 26]) p.box(x, 28, 2, 1, skin); p.box(23, 22, 4, 4, shade(shade(b))); p.box(15, 23, 3, 2, skin); }); });   // it has seen better days
      p.at(pose.head[0] + lean, pose.head[1], () => {
        p.layer(() => { p.round(9, 4, 23, 18, 6, skin); p.both(() => p.round(7, 12, 3, 4, 1, skin, true)); }, true);
        if (bare) p.layer(() => { p.poly([[9, 8], [9, 3], [12, 5], [14, 0], [17, 4], [20, 1], [22, 4], [22, 7], [18, 6], [14, 8]], dark); });
        if (bare) p.layer(() => { p.oval(27, 4.5, 3.6, 2.4, "#f2a3b8"); }); if (bare) { p.box(25, 4, 2, 1, "#d97f98"); p.box(28, 3, 1, 2, "#d97f98"); }
        p.both(() => p.oval(14.5, 12.5, 3.4, 3.6, mix(skin, "#4d5f6b", 0.35), true));
        drawEyes(p, 20, 11, 5, eyes);
        grin(p, 20, 17, 4, pose.mouth);
        if (pose.mouth !== "sad") p.box(18, pose.mouth === "open" ? 17 : 19, 2, 1, WHITE);
        p.box(26, 17, 4, 1, dark); p.box(27, 16, 1, 3, dark); p.box(29, 16, 1, 3, dark);   // stitches
      });
      if (!pose.up && !pose.hold) p.layer(() => { p.oval(11 - w / 2, 23, 2, 2.4, b, true); p.box(9 - w / 2, 25, 4, 4, skin); if (!pose.reach) { p.oval(29 + w / 2, 23, 2, 2, b, true); p.box(28 + w / 2, 24, 4, 3, skin); } }, true);
      if (pose.reach) limb(p, [28, 23], pose.reach, skin, 4);
    },
    hands: (p, a) => paws(p, mix(a, "#8fb89a", 0.3)),
    mini(p, x, y, a) { p.box(x - 3, y - 5, 4, 2, mix(a, DARK, 0.68)); p.box(x + 2, y - 5, 2, 2, "#f2a3b8"); },
  },

  skeleton: {
    label: "Skeleton", special: "Just a framework, really", color: "violet", eyes: "blocks", accent: "#e9604f", waist: 27, hat: [20, 5, 9, [12, 8]], face: [20, 12], book: [20, 24], nudge: -4,
    thought: "bone", mark: ["XX...XX", "XXX.XXX", ".XXXXX.", ".XXXXX.", "XXX.XXX", "XX...XX"],   // crossed bones
    draw(p, { a, b, eyes, pose }) {
      const w = pose.stuffed ? 6 : 0, bone = mix(a, "#fffaf0", 0.88), hollow = mix(a, DARK, 0.8), jaw = pose.mouth === "open" ? 2 : 0;
      cheer(p, pose, bone, [27, 23], [35, 13], 2);
      p.layer(() => { p.box(15, 28, 2, 2, bone); p.box(24, 28, 2, 2, bone); for (const x of [11, 23]) p.round(x, 30, 7, 2, 1, bone, true); });
      p.layer(() => { p.box(19, 19, 3, 9, bone); p.round(12 - w, 21, 17 + 2 * w, 2, 1, bone); p.round(13 - w, 24, 15 + 2 * w, 2, 1, bone); p.round(15, 27, 11, 2, 1, bone); });
      p.at(...pose.head, () => {
        p.layer(() => p.round(14, 14 + jaw, 13, 6, 2, bone), true);
        if (jaw) p.box(15, 18, 11, 2, hollow);
        p.layer(() => { p.oval(20, 10, 11.5, 8.5, bone, false, 17); }, true);
        p.both(() => p.oval(15, 11, 3.6, 3.8, hollow, true));
        drawEyes(p, 20, 10, 4, eyes, "#ffe9a8", true);
        p.put(20, 14, hollow); p.box(19, 15, 3, 1, hollow);
        for (const x of [16, 18, 20, 22, 24]) p.box(x, 17 + jaw, 1, 2, mix(bone, hollow, 0.55));   // teeth
        if (pose.mouth === "smile" || !pose.mouth) p.both(() => p.put(13, 16, hollow)); else if (pose.mouth === "sad") p.both(() => p.put(13, 19, hollow));
        p.line([24, 3], [26, 6], 1, mix(bone, hollow, 0.4)); p.put(25, 6, mix(bone, hollow, 0.4));   // a crack
      });
      const y = 20 + min(2, max(0, pose.head[1])) + jaw / 2;   // his bow tie
      p.layer(() => { p.poly([[14, y - 1], [20, y + 1], [14, y + 4]], b); p.poly([[27, y - 1], [21, y + 1], [27, y + 4]], b); p.box(19, y, 3, 3, shade(b)); });
      if (!pose.up && !pose.hold) p.layer(() => { p.line([11 - w, 22], [9 - w, 27], 2, bone); if (!pose.reach) p.line([30 + w, 22], [32 + w, 27], 2, bone); });
      if (pose.reach) { limb(p, [28, 22], pose.reach, bone, 2); p.layer(() => p.oval(...pose.reach, 1.4, 1.4, bone, true)); }
    },
    hands: (p, a) => paws(p, mix(a, "#fffaf0", 0.88)),
    mini(p, x, y, a) { p.oval(x, y - 1, 4, 4.6, mix(a, "#fffaf0", 0.88), true); },
    miniFace(p, x, y) { p.box(x - 2, y - 2, 2, 3, "#2b2740"); p.box(x + 1, y - 2, 2, 3, "#2b2740"); return "#ffe9a8"; },
  },

  popcorn: {
    label: "Popcorn", special: "Runs on several hundred kernels", color: "coral", eyes: "happy", accent: "#fbdc7e", waist: 28, hat: [20, 6, 9, [14, 11]], face: [20, 22], book: [20, 28], nudge: -4,
    thought: "pops", mark: [".XX.XX.", "XXXXXXX", ".XXXXX.", ".X.X.X.", ".X.X.X.", ".X.X.X."],   // a full box
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 3 : 0, stripe = mix(a, "#dc3b43", 0.45), corn = "#fff4d6";
      const piece = (x, y) => { p.oval(x - 1.5, y, 2.2, 2, corn, true); p.oval(x + 1.5, y, 2.2, 2, corn, true); p.oval(x, y - 1.6, 2.2, 1.8, corn, true); p.box(x, y, 2, 1, b); p.put(x - 2, y + 1, b); };
      cheer(p, pose, stripe, [30, 23], [38, 15]);
      if (pose.up) for (const [i, [x, y]] of [[9, 0], [19, -2], [31, 1]].entries()) p.layer(() => piece(x, y + (floor(time * 5) + i) % 3));   // pop
      p.at(...pose.head, () => { for (const [x, y] of bare ? [[14, 5], [21, 3], [28, 6], [9, 10], [17, 9], [25, 9], [32, 11]] : [[8, 10], [33, 10], [16, 11], [25, 11]]) p.layer(() => piece(x, y), true); });
      p.layer(() => {
        p.poly([[8 - w, 14], [33 + w, 14], [30 + w, 32], [11 - w, 32]], PAPER);
        p.inside(() => { for (const x of [8 - w, 14 - w / 2, 24 + w / 2, 30 + w]) p.box(x, 12, 3, 21, stripe); p.box(29 + w, 12, 1, 21, shade(PAPER)); });
        for (let x = 8 - w; x < 33 + w; x += 4) p.box(x + 1, 13, 2, 1, PAPER);
      });
      p.at(...pose.head, () => {
        p.at(0, pose.hold ? -3 : 0, () => {
          p.layer(() => p.round(11, 17, 19, 12, 4, PAPER, true), true);
          drawEyes(p, 20, 20, 4, eyes);
          blush(p, "#f4a79a", 23, 7);
          drawMouth(p, 20, pose.hold ? 23 : 24, pose.mouth);
        });
      });
      arms(p, pose, stripe, [33, 23]);
    },
    hands: (p, a) => paws(p, mix(a, "#dc3b43", 0.45), 30),
    mini(p, x, y, a, b) { p.oval(x - 2, y - 4, 1.6, 1.6, "#fff4d6", true); p.oval(x + 2, y - 4, 1.6, 1.6, "#fff4d6", true); p.oval(x, y - 6, 1.6, 1.6, b, true); },
  },

  cron: {
    label: "Alarm clock", special: "Never misses a cron job", color: "mint", eyes: "blocks", accent: "#f3c14b", waist: 28, hat: [20, 5, 8, [13, 10]], face: [20, 16], book: [20, 26], nudge: -4,
    thought: "hourglass", mark: ["XX...XX", "..XXX..", ".X.X.X.", ".X.XXX.", ".X...X.", "..XXX.."],   // an alarm clock
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 3 : 0, body = mix(a, "#2f8f86", 0.25), rings = (pose.glow || 0) > 0, shake = rings ? floor(time * 8) % 2 : 0, down = pose.mood === "sad";
      cheer(p, pose, body, [30, 22], [38, 13]);
      p.layer(() => { p.line([13, 28], [10, 31], 3, b); p.line([27, 28], [30, 31], 3, b); });
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { p.line([20, 6], [20 + (rings ? shake * 4 - 2 : 0), 1], 1, "#8d93a6"); p.box(19 + (rings ? shake * 4 - 2 : 0), 0, 3, 2, "#8d93a6"); });   // the hammer
        for (const m of [-1, 1]) p.layer(() => { p.oval(20 + m * (10 + (rings && shake ? 1 : 0)), 5, 5, 4, b, false, 6); p.box(20 + m * 10, 0, 1, 1, b); });
        p.layer(() => {
          p.oval(20, 17.5, 13 + w, 12, body);
          p.inside(() => { p.oval(20, 17.5, 10 + w, 9.4, PAPER, true); });
        });
        p.box(20, 9, 1, 2, "#9aa0ad"); p.both(() => p.box(11 - w, 17, 2, 1, "#9aa0ad")); p.box(20, 25, 1, 2, "#9aa0ad");
        drawEyes(p, 20, 13, 4, eyes);
        // The hands are his moustache: ten past ten on a good day, twenty past eight on a bad one.
        p.line([20, 19], [15, down ? 21 : 17], 1, body); p.line([20, 19], [27, down ? 21 : 17], 1, body); p.box(19, 18, 3, 2, shade(shade(body)));
        drawMouth(p, 20, 21, pose.mouth);
      });
      if (rings) p.both(() => { p.box(2, 3 + shake, 2, 1, b); p.box(3, 7 - shake, 1, 1, b); });
      arms(p, pose, body, [33, 21]);
    },
    hands: (p, a) => paws(p, mix(a, "#2f8f86", 0.25), 28),
    mini(p, x, y, a, b) { p.box(x - 4, y - 5, 3, 2, b); p.box(x + 2, y - 5, 3, 2, b); },
  },

  cookie: {
    label: "Cookie", special: "You already accepted him", color: "orange", eyes: "happy", accent: "#6b4334", waist: 28, hat: [19, 6, 9, [13, 9]], face: [20, 17], book: [20, 25], nudge: -4,
    thought: "milk", mark: ["..XXX..", ".XX.XX.", "XXXXXXX", "X.XXX.X", ".XXXXX.", "..X.X.."],   // a cookie
    draw(p, { a, b, bare, eyes, pose }) {
      const w = pose.stuffed ? 3 : 0, dough = mix(a, "#d9a25f", 0.55), crust = mix(dough, "#8a5230", 0.35);
      cheer(p, pose, crust, [30, 20], [38, 11]);
      feet(p, crust, 11, 6);
      p.at(...pose.head, () => {
        p.layer(() => {
          p.oval(20, 16.5, 13.5 + w, 12.5, crust); p.oval(19.5, 16, 12 + w, 11, dough, true);
          if (!pose.stuffed) p.cut(() => { p.oval(31.5, 7, 3.6, 3.4, dough, true); p.oval(26, 3.5, 2.4, 2.6, dough, true); p.oval(34, 13, 2.2, 2, dough, true); });   // somebody had a bite
        });
        for (const [x, y, r] of [[12, 9, 1.6], [19, 7, 1.4], [10, 21, 1.5], [15, 25, 1.3], [26, 25, 1.7], [30, 20, 1.4], [23, 10, 1.2]]) { p.oval(x, y, r, r, b, true); p.put(x - 1, y - 1, mix(b, WHITE, 0.35)); }
        drawEyes(p, 20, 14, 5, eyes);
        blush(p, "#ee9c7c", 18, 8);
        drawMouth(p, 20, 18, pose.mouth);
      });
      if (bare && !pose.busy && !pose.stuffed) { p.box(35, 5, 1, 1, crust); p.box(33, 2, 1, 1, crust); }   // crumbs
      arms(p, pose, crust, [33, 20]);
    },
    hands: (p, a) => paws(p, mix(mix(a, "#d9a25f", 0.55), "#8a5230", 0.35), 28),
    mini(p, x, y, a, b) { p.box(x - 3, y - 4, 2, 1, b); p.box(x + 2, y - 3, 1, 1, b); p.box(x - 2, y + 2, 1, 1, b); },
  },

  gopher: {
    label: "Gopher", special: "Just came up to see",
    color: "sky", eyes: "blocks", accent: "#f7e0c0", waist: 26, hat: [20, 5, 9, [13, 9]], face: [20, 13], book: [20, 24], nudge: -4,
    thought: "tunnel", mark: ["..XXX..", ".X...X.", "XXXXXXX", "...X...", "...X...", "..XXX.."],   // a spade
    draw(p, { a, b, eyes, pose }) {
      const wide = pose.stuffed ? 4 : 0;
      cheer(p, pose, a, [30, 22], [38, 13], 4);
      p.at(...pose.head, () => p.layer(() => p.both(() => { p.oval(11, 4, 2, 2, a, true); p.box(11, 3, 1, 2, shade(shade(a))); })));   // ears
      p.layer(() => { p.round(9 - wide, 13, 23 + 2 * wide, 19, 6, a); p.inside(() => p.oval(20, 27, 7 + wide, 6, b, true)); });
      p.at(...pose.head, () => {
        p.layer(() => p.round(8, 4, 25, 19, 9, a), true);
        p.both(() => p.oval(14.5, 11.5, 4, 4.2, mix(a, WHITE, 0.82), true));
        drawEyes(p, 20, 10, 5, eyes);
        p.oval(20, 18, 5, 2.8, b, true); p.round(18, 15, 5, 2, 1, mix(a, DARK, 0.75), true);   // his snout, and his nose
        if (pose.mouth === "open") p.box(18, 18, 5, 4, p.ink); else drawMouth(p, 20, 18, pose.mouth);
        if (pose.mouth !== "sad") { p.box(19, 19, 3, 2, WHITE); p.box(20, 19, 1, 2, mix(a, WHITE, 0.6)); }   // two teeth
      });
      p.layer(() => {   // the hole he has just come out of
        p.oval(20, 31, 16 + wide / 2, 3.4, EARTH, false, 32);
        p.inside(() => { for (const [x, y] of [[9, 30], [14, 31], [22, 30], [28, 31], [31, 30]]) p.box(x, y, 2, 1, mix(EARTH, WHITE, 0.3)); });
      });
      arms(p, pose, a, [31, 26], 2, 2.4);
    },
    hands: (p, a) => paws(p, a),
    mini(p, x, y, a, b) { p.box(x - 4, y - 4, 2, 2, a); p.box(x + 3, y - 4, 2, 2, a); p.put(x, y + 2, b); },
  },

  mug: {
    label: "Mug", special: "Runs on coffee, and is full of it",
    color: "moss", eyes: "big", accent: "#c98a5c", waist: 28, hat: [20, 8, 10, [13, 9]], face: [20, 17], book: [20, 27], nudge: -3,
    thought: "doughnut", mark: [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."],   // a heart
    draw(p, { a, bare, eyes, pose, time }) {
      const wide = pose.stuffed ? 3 : 0, sad = pose.mood === "sad", left = 9 - wide, s = sway(time, pose.busy);
      cheer(p, pose, a, [30, 17], [38, 7]);
      p.layer(() => { for (const x of [12, 23]) p.round(x, 29, 6, 3, 1, shade(shade(a)), true); });   // feet
      p.at(...pose.head, () => {
        if (bare && !sad) for (const [x, m] of [[16, 1], [23, -1]]) for (const [y, dx] of [[4, 0], [2, 1], [0, 0], [-2, -1]]) p.box(x + m * s * dx, y, 2, 2, y > 1 ? "#dfe2ea" : "#c3c8d5");   // he goes cold when he is down
        p.layer(() => { p.oval(left - 1, 19, 6, 6, a); p.cut(() => p.oval(left - 2, 19, 3, 3, a)); });   // his handle: a hand on his hip
        p.layer(() => { p.round(left, 8, 23 + 2 * wide, 22, 4, a); p.inside(() => p.box(left + 1, 13, 1, 11, mix(a, WHITE, 0.45))); });
        p.layer(() => { p.oval(20, 8, 11 + wide, 2.4, mix(a, WHITE, 0.4), true); p.inside(() => p.oval(20, 8, 9 + wide, 1.2, COFFEE, true)); });
        if (pose.stuffed) for (const [x, h] of [[8, 9], [10, 5], [30, 7]]) p.box(x, 9, 2, h, COFFEE);   // full to the brim, and over it
        drawEyes(p, 20, 15, 5, eyes);
        for (const cheek of [11, 27]) p.box(cheek, 19, 3, 2, mix(a, "#ff9d8a", 0.55));
        drawMouth(p, 20, 20, pose.mouth);
      });
      if (pose.reach) limb(p, [31, 22], pose.reach, a);
      else if (!pose.up && !pose.hold) p.layer(() => p.oval(33 + wide, 22, 1.6, 2.4, a, true), true);
    },
    hands: (p, a) => paws(p, a, 29),
    mini(p, x, y, a) { p.box(x - 3, y - 5, 7, 1, mix(a, WHITE, 0.4)); p.box(x - 2, y - 4, 5, 1, COFFEE); p.box(x + 5, y - 1, 1, 3, a); },
  },
});

/** Everybody in this round. */
export const MORE = Object.freeze({ ...PENGUINS, ...PLANTS, ...FUN });

/** What the fun guys turn over in their minds; see NEXT_THOUGHTS in next-guys.js. */
export const MORE_THOUGHTS = Object.freeze({
  /** A tunnel, a little longer each time he looks. */
  tunnel(p, u) { const long = min(12, 3 + floor(u * 3)); p.round(46, 8, 15, 10, 2, EARTH, true); p.box(46, 12, long, 3, "#4a3440"); p.box(45 + long, 11, 2, 4, "#c9a07c"); },
  /** A doughnut, one bite after another until there is none. */
  doughnut(p, u) {
    const eaten = Math.floor(u * 2);
    for (let y = 6; y <= 17; y++) for (let x = 47; x <= 59; x++) {
      const dx = x - 53, dy = y - 11.5, far = Math.hypot(dx, dy), turn = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1;
      if (far < 1.8 || far > 6 || turn * 7 < eaten) continue;
      p.put(x, y, far > 5 || dy > 3.6 ? "#d9a066" : "#f39bb5");
    }
    [[53, 7], [57, 9], [57, 13], [54, 15], [50, 14], [49, 10], [50, 7]].forEach(([x, y], i) => { if (i >= eaten) p.put(x, y, [WHITE, HUE.gold, HUE.blue][i % 3]); });   // sprinkles
  },
  /** Containers, stacked. */
  stack(p, u) { [[47, 14, "#e8836f"], [54, 14, "#6aa3d8"], [50, 10, "#f2cf5b"], [50, 6, "#7bbd8a"]].forEach(([x, y, c], i) => { if (u >= i * 0.7) { const top = min(y, 4 + round((u - i * 0.7) * 30)); p.box(x, top, 6, 3, c); p.box(x + 2, top, 1, 3, shade(c)); p.box(x + 4, top, 1, 3, shade(c)); } }); },
  /** A small, well-kept fire. */
  flame(p, u) { const n = floor(u / 0.25) % 2; p.poly([[49, 17], [48, 12], [51, 9 - n], [52, 5 + n], [56, 10], [57, 13], [56, 17]], "#ee8a3c"); p.poly([[51, 17], [51, 14], [53, 11 + n], [55, 14], [54, 17]], "#f7d14e"); },
  /** A potion that changes its mind. */
  potion(p, u) { const c = ["#a48ad6", "#62b37c", "#e8688a", "#6aa3d8"][floor(u) % 4]; p.box(52, 5, 3, 4, "#c9d3e4"); p.box(51, 5, 5, 1, "#a5714d"); p.oval(53, 13, 5, 4, "#c9d3e4", true); p.oval(53, 14, 4, 2.6, c, true); p.put(51 + floor(u * 4) % 4, 10 - floor(u * 4) % 3, c); },
  /** A toadstool, just the right size to sit under. */
  toadstool(p, u) { const h = min(4, floor(u * 2)); p.box(51, 17 - h, 5, h + 1, PAPER); p.oval(53, 13 - h / 2, 3 + h, 3 + h / 2, "#d9485a", true, 14 - h / 2); p.box(50, 11 - h / 2, 2, 1, WHITE); p.box(55, 12 - h / 2, 1, 1, WHITE); },
  /** A throwing star, thrown. */
  shuriken(p, u) { const x = 48 + floor(u * 5) % 11, turn = floor(u / 0.1) % 2; if (turn) { p.box(x - 3, 11, 7, 1, "#59627c"); p.box(x, 8, 1, 7, "#59627c"); } else for (let i = -2; i <= 2; i++) { p.put(x + i, 11 + i, "#59627c"); p.put(x + i, 11 - i, "#59627c"); } p.box(x - 1, 10, 3, 3, "#8d98b5"); p.put(x, 11, WHITE); },
  /** The way to the treasure. */
  map(p, u) { p.box(46, 6, 15, 11, "#ecd2a4"); p.box(50, 6, 1, 11, "#d9b981"); p.box(55, 6, 1, 11, "#d9b981"); const way = [[47, 14], [49, 12], [51, 13], [53, 11], [55, 12]], n = floor(u * 2); way.forEach(([x, y], i) => { if (i < n) p.put(x, y, "#8a5f44"); }); if (n > 5) p.art(["X.X", ".X.", "X.X"], 57, 8, "#d9485a"); },
  /** What else. */
  brain(p, u) { const y = floor(u / 0.4) % 2; p.oval(51, 11 - y, 4, 4, "#f2a3b8", true); p.oval(56, 11 - y, 4, 4, "#f2a3b8", true); p.box(53, 7 - y, 1, 8, "#d97f98"); p.box(49, 10 - y, 3, 1, "#d97f98"); p.box(50, 13 - y, 2, 1, "#d97f98"); p.box(55, 9 - y, 3, 1, "#d97f98"); p.box(56, 12 - y, 3, 1, "#d97f98"); },
  /** A bone, end over end. */
  bone(p, u) { const turn = floor(u * 2) % 4, c = "#b9b0cf", at = [[5, 0], [4, 4], [0, 4], [-4, 4]][turn]; p.line([53 - at[0], 11 - at[1]], [53 + at[0], 11 + at[1]], 2, c); for (const m of [-1, 1]) { const x = 53 + m * at[0], y = 11 + m * at[1]; p.oval(x - Math.sign(at[1]), y + Math.sign(at[0]), 1.3, 1.3, c, true); p.oval(x + Math.sign(at[1]), y - Math.sign(at[0]), 1.3, 1.3, c, true); } },
  /** One kernel after another. */
  pops(p, u) { [48, 53, 58].forEach((x, i) => { const at = u - 0.4 - i * 0.9; if (at < 0) p.box(x, 16, 2, 2, "#dfa53c"); else { const y = 14 - round(max(0, sin(min(1, at * 1.6) * PI)) * 7); p.oval(x - 1, y, 1.6, 1.6, "#f7e3a8", true); p.oval(x + 1, y - 1, 1.6, 1.6, "#f7e3a8", true); p.put(x, y, "#dfa53c"); } }); },
  /** Sand, running out. */
  hourglass(p, u) { const n = min(4, floor(u * 1.2)); p.box(48, 5, 10, 1, "#a5714d"); p.box(48, 17, 10, 1, "#a5714d"); p.poly([[49, 6], [57, 6], [53, 11], [57, 17], [49, 17], [53, 11]], "#d3ecf6"); for (let i = 0; i < 4 - n; i++) p.box(51 - (3 - n - i > 0 ? 1 : 0), 9 - i, 5, 1, "#dfa53c"); for (let i = 0; i < n; i++) p.box(50 + i, 16 - i, 7 - 2 * i, 1, "#dfa53c"); if (n < 4) p.box(53, 10, 1, 6, "#dfa53c"); },
  /** A glass of milk. He tries not to think about it. */
  milk(p, u) { const full = 9 - floor(u) * 2; p.box(49, 5, 8, 13, "#c9dcea"); p.box(50, 5, 6, 12, "#eaf4fa"); p.box(50, 17 - full, 6, full, WHITE); p.box(50, 17 - full, 6, 1, "#d6dbe8"); },
});
