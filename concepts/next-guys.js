/**
 * Twenty guys to choose from, none of them in the app. Each is drawn with
 * the same kit and has everything those in src/guys.js have (the comment
 * above GUYS there says what that is), so one that is picked moves over as he
 * is: his entry to GUYS, his thought to THOUGHTS in src/props.js, and his id
 * and label to PARTS in src/appearance.js.
 */
import { PAPER, WHITE, mix, shade } from "../src/pen.js";
import { drawEyes, drawMouth } from "../src/wardrobe.js";

export const DARK = "#14122a";
const { sin, cos, round, floor, abs, min, max, PI } = Math;

/* ---- what several of them share ---- */

export const limb = (p, from, to, c, w = 3) => p.layer(() => p.line(from, to, w, c));
/** Both arms in the air. Drawn before his body, so that they come from behind it. */
export const cheer = (p, pose, c, [x, y], [tx, ty], w = 3) => { if (pose.up) for (const m of [1, -1]) limb(p, [20 + m * (x - 20), y], [20 + m * (tx - 20), ty], c, w); };
/** His arms at his sides, and the one that reaches for something. (x, y) is his right shoulder. */
export const arms = (p, pose, c, [x, y], rx = 1.5, ry = 2.2) => {
  if (!pose.up && !pose.hold) p.layer(() => { p.oval(40 - x, y, rx, ry, c, true); if (!pose.reach) p.oval(x, y, rx, ry, c, true); }, true);
  if (pose.reach) limb(p, [x, y], pose.reach, c);
};
export const feet = (p, c, x = 11, w = 7) => p.layer(() => { for (const at of [x, 41 - x - w]) p.round(at, 29, w, 3, 1, c, true); });
/** His hands over the edge of a book. */
export const paws = (p, c, y = 26) => { for (const x of [6, 31]) p.layer(() => p.round(x, y, 4, 4, 1, c, true)); };
/** Something of his that keeps moving takes four steps, a second each, or two while he works: a drawing with more in it is too long for the app. */
export const step = (time, isBusy) => { const n = floor(isBusy ? time / 2 : time); return (((n % 4) + 4) % 4) * PI / 2; };
/** A mouth like drawMouth's, reaching w pixels to either side. */
export const grin = (p, x, y, w, kind = "smile", ink = p.ink) => {
  if (kind === "none") return;
  if (kind === "open") { p.round(x - w + 1, y, 2 * w - 1, 4, 1, ink, true); return; }
  p.box(x - w + 1, y + (kind === "sad" ? 0 : 1), 2 * w - 1, 1, ink);
  if (kind !== "flat") for (const m of [-w, w]) p.put(x + m, y + (kind === "sad" ? 1 : 0), ink);
};
/** A flat bill, w pixels to either side of x. It says the same as a mouth does. */
export const bill = (p, x, y, w, c, kind = "smile") => {
  const line = shade(shade(shade(c))), open = kind === "open";
  p.layer(() => {
    p.box(x - w + 1, y, 2 * w - 1, 1, c); p.box(x - w, y + 1, 2 * w + 1, 2, c); p.box(x - w + 2, y + 3, 2 * w - 3, open ? 3 : 1, open ? p.ink : shade(c));
    if (open) p.box(x - w + 3, y + 5, 2 * w - 5, 1, shade(c));
  });
  if (!open) grin(p, x, y + (kind === "smile" ? 1 : 2), w - (kind === "smile" ? 0 : 1), kind, line);
};
export const blush = (p, c, y, gap) => { for (const m of [-1, 1]) p.box(20 + m * gap - 1, y, 3, 2, c); };

/** Every one of them: his `label`, and what is `special` about him, in a few words. */
export const NEXT = Object.freeze({
  duck: {
    label: "Rubber duck", special: "Listens while you debug",
    color: "gold", eyes: "blocks", accent: "#ec8440", waist: 27, hat: [20, 6, 7, [10, 7]], face: [20, 13], book: [20, 24], nudge: -4,
    thought: "bubbles", mark: ["..XX...", ".XXXX..", "XXXXX..", "..XXXXX", "..XXXXX", "...XXX."],   // a duck
    draw(p, { a, b, bare, eyes, pose }) {
      const w = pose.stuffed ? 3 : 0;
      cheer(p, pose, a, [30, 24], [37, 16], 4);
      p.layer(() => p.curve([[11, 29], [5, 26], [2, 17], [7, 20], [13, 21]], a));   // tail
      p.layer(() => { p.oval(20, 25, 13 + w, 7, a, false, 31); p.inside(() => p.oval(20, 30, 9 + w, 4, mix(a, WHITE, 0.4), true)); });
      p.at(...pose.head, () => {
        p.layer(() => { if (bare) p.curve([[18, 6], [16, 1], [20, 3], [23, 0], [22, 6]], a, true); p.oval(20, 12.5, 10, 9, a); }, true);
        drawEyes(p, 20, 9, 5, eyes);
        bill(p, 20, 14, 6, b, pose.mouth);
      });
      arms(p, pose, a, [32, 25], 2, 3);
    },
    hands: (p, a) => paws(p, a, 27),
    mini(p, x, y, a, b) { p.box(x, y - 5, 1, 2, a); p.box(x - 2, y + 2, 5, 1, b); },
  },

  penguin: {
    label: "Penguin", special: "Dressed for the occasion",
    color: "sky", eyes: "blocks", accent: "#ee9a4c", waist: 27, hat: [20, 6, 8, [12, 8]], face: [20, 13], book: [20, 23], nudge: -4,
    thought: "fish", mark: [".XXXXX.", ".X...X.", ".X...X.", ".XX.XX.", ".XXXXX.", "XX...XX"],   // a penguin's shirt front
    draw(p, { a, b, eyes, pose }) {
      const w = pose.stuffed ? 4 : 0, front = mix(a, WHITE, 0.88), coat = mix(a, DARK, 0.28);
      cheer(p, pose, coat, [30, 21], [37, 12], 4);
      feet(p, b, 12, 7);
      p.layer(() => { p.oval(20, 22, 11 + w, 9, coat, false, 29); p.inside(() => p.oval(20, 25, 7 + w, 8, front, true)); });
      p.at(...pose.head, () => {
        p.layer(() => { p.oval(20, 13, 11.5, 9, coat); p.inside(() => { p.oval(15, 13, 4.5, 5, front, true); p.oval(25, 13, 4.5, 5, front, true); p.oval(20, 18, 7, 4, front, true); }); }, true);
        drawEyes(p, 20, 11, 4, eyes);
        const open = pose.mouth === "open";
        if (open) p.box(19, 18, 3, 2, p.ink);
        p.box(18, 15, 5, 1, b); p.box(18, 16, 5, 1, b); p.box(19, 17, 3, 1, shade(b));
        if (open) p.box(19, 20, 3, 1, shade(b)); else if (pose.mouth === "sad") { p.put(17, 17, shade(b)); p.put(23, 17, shade(b)); }
      });
      arms(p, pose, coat, [31, 22], 1.7, 4.5);
    },
    hands: (p, a) => paws(p, mix(a, DARK, 0.28)),
    mini(p, x, y, a, b) { p.box(x - 3, y + 3, 2, 1, b); p.box(x + 2, y + 3, 2, 1, b); p.box(x - 1, y - 5, 3, 1, a); },
  },

  frog: {
    label: "Frog", special: "The widest smile of them all",
    color: "moss", eyes: "white", accent: "#f0a79a", waist: 27, hat: [20, 8, 5, [17, 1]], face: [20, 13], book: [20, 23], nudge: -1,
    thought: "fly", mark: [".XX.XX.", "XXXXXXX", "XX...XX", "XXX.XXX", "XXX.XXX", ".XX.XX."],   // a lily pad
    draw(p, { a, b, eyes, pose }) {
      const w = pose.stuffed ? 4 : 0;
      cheer(p, pose, a, [29, 24], [36, 17]);
      p.layer(() => { p.oval(20, 25, 10 + w, 6, a); p.inside(() => p.oval(20, 28, 6 + w, 6, mix(a, WHITE, 0.6), true)); });
      feet(p, a, 7, 9);
      p.at(...pose.head, () => {
        p.layer(() => { p.both(() => p.oval(9.5, 8.5, 4.5, 4.5, a)); p.oval(20, 15.5, 14, 7.5, a); p.inside(() => p.oval(20, 21.5, 11, 3.5, mix(a, WHITE, 0.4), true)); }, true);
        p.both(() => p.oval(9.5, 8, 2.6, 2.8, mix(a, WHITE, 0.72), true));
        drawEyes(p, 20, 7, 10, eyes);
        blush(p, b, 15, 11);
        p.put(18, 13, p.edge); p.put(22, 13, p.edge);
        grin(p, 20, 17, 8, pose.mouth);
      });
      arms(p, pose, a, [30, 26]);
    },
    hands: (p, a) => paws(p, a),
    mini(p, x, y, a) { p.box(x - 3, y - 5, 2, 2, a); p.box(x + 2, y - 5, 2, 2, a); },
  },

  bunny: {
    label: "Bunny", special: "His ears say how he feels",
    color: "coral", eyes: "big", accent: "#fbe3dc", waist: 27, hat: [20, 8, 7, [12, 7]], face: [20, 15], book: [20, 24], nudge: -5,
    thought: "carrot", mark: [".X...X.", ".X...X.", ".XX.XX.", ".XXXXX.", ".XXXXX.", "..XXX.."],   // a bunny
    draw(p, { a, b, bare, eyes, pose }) {
      const w = pose.stuffed ? 5 : 0, down = !bare || pose.mood === "sad";
      cheer(p, pose, a, [28, 24], [35, 17]);
      p.layer(() => p.oval(9 - w, 26, 3, 3, b));   // a cotton tail
      p.layer(() => { p.oval(20, 25, 9 + w, 6, a); p.inside(() => p.oval(20, 29, 6 + w, 5, b, true)); });
      feet(p, a, 9, 9);
      p.at(...pose.head, () => {
        p.layer(() => {   // ears: up, or hanging when he is sad or has a hat on
          p.both(() => { if (down) p.curve([[14, 8], [8, 6], [4, 12], [5, 21], [9, 21], [11, 14]], a); else p.oval(14.5, 4.5, 2.8, 8, a); });
          p.inside(() => p.both(() => { if (down) p.curve([[9, 10], [7, 13], [7, 19], [9, 17]], b, true); else p.oval(14.5, 5, 1, 5.5, b, true); }));
        });
        p.layer(() => { p.oval(20, 15.5, 11, 8, a); p.inside(() => p.oval(20, 20, 5, 3.5, b, true)); }, true);
        drawEyes(p, 20, 13, 5, eyes);
        p.box(19, 17, 3, 1, "#c4707c");
        if (pose.mouth !== "sad" && pose.mouth !== "none") p.box(19, 20, 3, 2, WHITE);   // teeth
        drawMouth(p, 20, 18, pose.mouth);
        if (pose.mouth !== "sad" && pose.mouth !== "none") p.put(20, 21, mix(a, DARK, 0.4));
      });
      arms(p, pose, a, [28, 26]);
    },
    hands: (p, a) => paws(p, a),
    mini(p, x, y, a) { p.box(x - 2, y - 8, 1, 5, a); p.box(x + 2, y - 8, 1, 5, a); },
  },

  panda: {
    label: "Panda", special: "Always has a snack in his mouth",
    color: "silver", eyes: "blocks", accent: "#7fb56b", waist: 27, hat: [20, 6, 8, [12, 8]], face: [20, 14], book: [20, 23], nudge: -5,
    thought: "bamboo", mark: ["XX...XX", "XX...XX", ".......", ".X...X.", ".......", "..XXX.."],   // his face
    draw(p, { a, b, eyes, pose }) {
      const w = pose.stuffed ? 5 : 0, fur = mix(a, WHITE, 0.72), dark = mix(a, DARK, 0.72);
      cheer(p, pose, dark, [29, 23], [36, 16], 4);
      p.layer(() => { p.oval(20, 25, 10 + w, 6.5, fur); p.inside(() => p.box(0, 18, 40, 5, dark)); });
      feet(p, dark, 10, 8);
      p.at(...pose.head, () => {
        p.layer(() => p.both(() => p.oval(10, 6, 3.6, 3.6, dark)));
        p.layer(() => { p.oval(20, 14, 12.5, 8.5, fur); p.inside(() => p.both(() => p.oval(14.5, 13.8, 3.2, 3.6, dark, true))); }, true);
        drawEyes(p, 20, 12, 4, eyes, WHITE, true);
        p.box(19, 16, 3, 1, p.ink);
        drawMouth(p, 20, 18, pose.mouth);
        if (pose.mouth !== "open" && pose.mouth !== "sad") { p.line([23, 19], [28, 20], 1, shade(b)); p.box(28, 18, 2, 2, b); p.box(29, 21, 2, 1, b); }   // a sprig of bamboo
      });
      arms(p, pose, dark, [30, 25], 1.8, 2.8);
    },
    hands: (p, a) => paws(p, mix(a, DARK, 0.72)),
    mini(p, x, y, a) { p.box(x - 4, y - 5, 3, 2, mix(a, DARK, 0.6)); p.box(x + 2, y - 5, 3, 2, mix(a, DARK, 0.6)); },
  },

  elephant: {
    label: "Elephant", special: "Does everything with his trunk",
    color: "violet", eyes: "blocks", accent: "#f3b9c4", waist: 27, hat: [20, 6, 7, [15, 8]], face: [20, 14], book: [20, 24], nudge: -1,
    thought: "peanut", mark: ["XX.XX..", "XXXXXX.", "XXXXXXX", ".XXXX.X", ".X..X.X", ".X..X.."],   // an elephant
    draw(p, { a, b, eyes, pose }) {
      const w = pose.stuffed ? 5 : 0;
      cheer(p, pose, a, [28, 25], [35, 19]);
      p.layer(() => p.oval(20, 25, 10 + w, 6.5, a));
      feet(p, a, 10, 8);
      p.at(...pose.head, () => {
        p.layer(() => { p.both(() => p.oval(8, 13, 5.5, 8, a)); p.inside(() => p.both(() => p.oval(8, 14, 3, 5.5, b, true))); });
        p.layer(() => p.oval(20, 13, 10, 8.5, a), true);
        drawEyes(p, 20, 11, 5, eyes);
        blush(p, b, 16, 8);
        p.both(() => p.box(15, 19, 2, 3, WHITE));   // tusks
      });
      // His trunk: hanging, up in the air, or out to where it is needed. It lifts when he talks.
      const [hx, hy] = pose.head, from = [20 + hx, 17 + hy], tip = pose.mouth === "open" ? 2 : 0;
      const way = pose.reach ? [[23 + hx, 21 + hy], pose.reach] : pose.up ? [[20, 20], [31, 20], [35, 11]] : pose.mood === "sad" ? [[20 + hx, 27]] : [[20 + hx, 23 - tip + hy], [25 + hx, 25 - tip * 2 + hy]];
      p.layer(() => { let at = from; for (const to of way) { p.line(at, to, 4, a); at = to; } });
      for (const y of [17, 19]) p.box(19 + hx, y + hy, 2, 1, shade(shade(a)));
      if (!pose.up && !pose.hold) p.layer(() => { p.oval(11, 26, 1.5, 2.2, a, true); p.oval(29, 26, 1.5, 2.2, a, true); }, true);
    },
    hands: (p, a) => paws(p, a, 27),
    mini(p, x, y, a) { p.box(x - 4, y - 4, 3, 5, a); p.box(x + 2, y - 4, 3, 5, a); p.box(x, y - 6, 1, 3, a); },
  },

  lion: {
    label: "Lion", special: "Never has a bad hair day",
    color: "gold", eyes: "happy", accent: "#c8713f", waist: 27, hat: [20, 5, 8, [13, 9]], face: [20, 14], book: [20, 24], nudge: -5,
    thought: "butterfly", mark: ["X..X..X", "XX.X.XX", "XXXXXXX", "XXXXXXX", ".......", "XXXXXXX"],   // a crown
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 7 : 0, sway = round(sin(time * 1.7)), mane = pose.mood === "sad" ? 0 : 1;
      cheer(p, pose, a, [28, 25], [36, 19]);
      p.layer(() => p.curve([[12, 28], [6, 28], [3 + sway, 23], [4 + sway, 20], [6 + sway, 21], [7, 25], [12, 25]], a));
      p.layer(() => p.oval(4 + sway, 19, 2, 2.5, b));   // tail
      p.layer(() => { p.oval(20, 25, 9 + w, 6.5, a); p.inside(() => p.oval(20, 29, 5 + w, 5, mix(a, WHITE, 0.5), true)); });
      feet(p, a, 10, 7);
      p.at(...pose.head, () => {
        p.layer(() => { for (let i = 0; i < 11; i++) { const u = i / 11 * 2 * PI - PI / 2; if (bare || abs(i - 5.5) < 4.6) p.oval(20 + cos(u) * 10, 14 + sin(u) * 8.5, 3 + mane, 3 + mane, b); } p.oval(20, 14, 11, 9, b); });
        p.layer(() => { p.both(() => p.oval(12.5, 8, 2, 2, a)); p.oval(20, 14.5, 9, 7, a); p.inside(() => p.oval(20, 19, 5, 3, mix(a, WHITE, 0.55), true)); }, true);
        drawEyes(p, 20, 12, 4, eyes);
        p.box(19, 16, 3, 1, shade(shade(b))); p.put(20, 17, shade(shade(b)));
        drawMouth(p, 20, 18, pose.mouth);
      });
      arms(p, pose, a, [28, 26]);
    },
    hands: (p, a) => paws(p, a, 27),
    mini(p, x, y, a, b) { p.oval(x, y - 1, 4, 5, b, true); },
  },

  shark: {
    label: "Shark", special: "All teeth, no bite",
    color: "silver", eyes: "white", accent: "#e5817a", waist: 27, hat: [20, 6, 8, [12, 9]], face: [20, 14], book: [20, 23], nudge: -4,
    thought: "fin", mark: ["...XX..", "..XXX..", ".XXXX..", ".XXXXX.", ".......", "XX.XX.X"],   // a fin in the water
    draw(p, { a, b, bare, eyes, pose }) {
      const w = pose.stuffed ? 4 : 0, skin = mix(a, "#4a6b8c", 0.38), white = mix(a, WHITE, 0.85);
      cheer(p, pose, skin, [30, 23], [37, 14], 4);
      p.layer(() => p.poly([[13, 25], [6, 24], [1, 15], [0, 15], [1, 24], [-2, 30], [0, 31], [7, 29], [13, 30]], skin));   // tail
      p.layer(() => { p.round(9 - w, 16, 23 + 2 * w, 15, 7, skin); p.inside(() => p.oval(20, 27, 7 + w, 9, white, true)); });
      feet(p, skin, 11, 7);
      p.at(...pose.head, () => {
        if (bare) p.layer(() => p.poly([[14, 7], [17, 1], [23, -2], [24, -2], [23, 3], [26, 7]], skin));   // fin
        p.layer(() => { p.oval(20, 14, 12, 9, skin); p.inside(() => p.oval(20, 21, 10, 5, white, true)); }, true);
        drawEyes(p, 20, 10, 6, eyes);
        if (pose.mouth === "open") {
          p.layer(() => p.round(13, 16, 15, 6, 2, b, true));
          for (let x = 14; x < 27; x += 3) { p.box(x, 16, 2, 1, WHITE); p.put(x + (x > 20 ? 0 : 1), 17, WHITE); }
        } else if (pose.mouth === "sad") grin(p, 20, 18, 6, "sad");
        else if (pose.mouth !== "none") {
          grin(p, 20, 15, 8, pose.mouth);
          p.box(14, 17, 13, 2, WHITE); p.box(15, 19, 11, 1, p.ink);
          for (let x = 14; x < 28; x += 3) p.box(x, 17, 1, 2, p.ink);
        }
        p.both(() => { p.box(9, 15, 1, 2, p.edge); });   // gills
      });
      arms(p, pose, skin, [31, 24], 2, 3);
    },
    hands: (p, a) => paws(p, mix(a, "#4a6b8c", 0.38)),
    mini(p, x, y, a) { p.poly([[x - 2, y - 3], [x + 1, y - 8], [x + 2, y - 8], [x + 3, y - 3]], a); },
  },

  jelly: {
    label: "Jellyfish", special: "Lights up when he is happy",
    color: "violet", eyes: "closed", accent: "#f7b7cf", floats: true, hat: [20, 6, 8, [13, 9]], face: [20, 14], book: [20, 24], nudge: -4,
    thought: "moon", mark: [".XXXXX.", "XXXXXXX", "XXXXXXX", ".X.X.X.", "X.X.X..", ".X.X.X."],   // a jellyfish
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 3 : 0, glow = pose.glow || 0, light = glow > 0 ? mix(b, WHITE, 0.6) : mix(a, WHITE, glow < 0 ? 0.15 : 0.4);
      p.layer(() => [10, 15, 20, 25, 30].forEach((x, i) => {   // what trails behind him
        if (i === 4 && pose.reach) return;
        for (let y = 19; y < (i % 2 ? 31 : 28); y++) { const wave = round(sin(step(time, pose.busy) + y * 0.55 + i) * min(1.6, (y - 18) / 5)); p.box(x + wave - (i % 2 ? 0 : 1), y, i % 2 ? 1 : 2, 1, i % 2 ? b : a); }
      }));
      if (pose.up) for (const m of [-1, 1]) limb(p, [20 + m * 11, 19], [20 + m * 17, 11], a, 2);
      p.at(...pose.head, () => {
        p.layer(() => {
          p.oval(20, 15, 13 + w, 10.5, a, false, 19);
          for (let x = 8 - w; x <= 32 + w; x += 4) p.oval(x, 20, 1.8, 1.8, b, true);
          p.inside(() => { p.oval(20, 15, 9 + w, 7, light, true); p.box(12, 7, 4, 1, WHITE); p.box(10, 9, 2, 1, WHITE); });
        });
        drawEyes(p, 20, 12, 4, eyes);
        drawMouth(p, 20, 16, pose.mouth);
        blush(p, b, 15, 8);
      });
      if (pose.reach) limb(p, [30, 20], pose.reach, a, 2);
    },
    hands(p, a) { for (const x of [7, 33]) p.layer(() => p.oval(x, 28, 1.6, 2, a, true)); },
    mini(p, x, y, a, b) { for (const dx of [-3, 0, 3]) p.box(x + dx, y + 3, 1, 3, dx ? a : b); },
  },

  toast: {
    label: "Toast", special: "Comes with butter",
    color: "orange", eyes: "happy", accent: "#fbdf7a", waist: 27, hat: [20, 5, 9, [14, 9]], face: [20, 16], book: [20, 25], nudge: -4,
    thought: "butter", mark: [".XX.XX.", "XXXXXXX", ".X...X.", ".X...X.", ".X...X.", ".XXXXX."],   // a slice
    draw(p, { a, b, bare, eyes, pose }) {
      const crust = mix(a, "#8a4a22", 0.3), crumb = mix(a, "#fff1cf", 0.72), w = pose.stuffed ? 3 : 0;
      cheer(p, pose, crust, [30, 21], [37, 13]);
      feet(p, crust, 12, 5);
      p.at(...pose.head, () => {
        const slice = (d, c, flat) => { p.oval(13 - w, 10, 6.5 - d, 5.5 - d, c, flat); p.oval(27 + w, 10, 6.5 - d, 5.5 - d, c, flat); p.round(9 - w + d, 9 + d, 23 + 2 * w - 2 * d, 20 - 2 * d, 3, c, flat); if (!d) p.box(13, 5, 15, 5, c); };
        p.layer(() => { slice(0, crust); p.inside(() => { slice(2, crumb, true); p.box(13, 7, 15, 6, crumb); }); });
        if (bare) { p.layer(() => { p.round(15, 5, 9, 5, 1, b, true); p.box(17, 10, 2, 2, b); p.box(21, 10, 1, 1, b); }, true); p.box(16, 6, 4, 1, WHITE); }   // butter
        drawEyes(p, 20, 15, 4, eyes);
        blush(p, "#ee9f86", 18, 8);
        drawMouth(p, 20, 20, pose.mouth);
      });
      arms(p, pose, crust, [32, 22]);
    },
    hands: (p, a) => paws(p, mix(a, "#8a4a22", 0.3), 28),
    mini(p, x, y, a, b) { p.box(x - 4, y - 4, 9, 3, a); p.box(x - 1, y - 5, 3, 2, b); },
  },

  onigiri: {
    label: "Rice ball", special: "Wrapped up and ready to go",
    color: "silver", eyes: "blocks", accent: "#e98d84", waist: 28, hat: [20, 8, 6, [11, 9]], face: [20, 16], book: [20, 24], nudge: -4,
    thought: "bowl", mark: ["...X...", "..XXX..", ".XXXXX.", ".X...X.", "XX...XX", "XXXXXXX"],   // a rice ball
    draw(p, { a, b, eyes, pose }) {
      const rice = mix(a, WHITE, 0.78), nori = mix(a, "#16241f", 0.8), w = pose.stuffed ? 4 : 0;
      cheer(p, pose, rice, [29, 23], [36, 15]);
      p.at(0, pose.head[1] > 1 ? 1 : 0, () => p.layer(() => {
        p.curve([[17, 5], [23, 5], [29, 13], [34 + w, 24], [32 + w, 30], [20, 31], [8 - w, 30], [6 - w, 24], [11, 13]], rice);
        p.inside(() => { p.round(13, 24, 15, 9, 1, nori, true); p.box(14, 25, 1, 5, mix(nori, WHITE, 0.2)); for (const [x, y] of [[17, 8], [23, 10], [12, 19], [29, 20], [9, 27], [31, 26], [21, 6]]) p.box(x, y, 2, 1, mix(a, WHITE, 0.45)); });
      }));
      p.at(...pose.head, () => {
        drawEyes(p, 20, 14, 4, eyes);
        blush(p, b, 17, 7);
        drawMouth(p, 20, 19, pose.mouth);
      });
      arms(p, pose, rice, [32, 25], 1.8, 2.2);
    },
    hands: (p, a) => paws(p, mix(a, WHITE, 0.78), 27),
    mini(p, x, y, a) { p.poly([[x - 3, y - 2], [x, y - 7], [x + 1, y - 7], [x + 4, y - 2]], a); },
  },

  avocado: {
    label: "Avocado", special: "Good on the inside",
    color: "moss", eyes: "blocks", accent: "#a5683f", waist: 28, hat: [20, 6, 6, [10, 8]], face: [20, 12], book: [20, 24], nudge: -4,
    thought: "hearts", mark: ["..XX...", ".XXXX..", ".XXXX..", "XX..XX.", "XX..XX.", ".XXXX.."],   // half an avocado
    draw(p, { a, b, bare, eyes, pose }) {
      const skin = mix(a, "#2f5a34", 0.45), flesh = mix(a, "#fbf6b8", 0.72), w = pose.stuffed ? 4 : 0;
      cheer(p, pose, skin, [30, 23], [37, 15]);
      feet(p, skin, 12, 6);
      const half = (d, c, flat) => p.curve([[17, 3 + d], [23, 3 + d], [28 - d, 8], [30 - d + w / 2, 15], [34 - d + w, 22], [31 - d + w, 29 - d], [20, 31 - d], [9 + d - w, 29 - d], [6 + d - w, 22], [10 + d - w / 2, 15], [12 + d, 8]], c, flat);
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { p.box(20, 0, 1, 4, b); p.curve([[21, 2], [23, -1], [27, -1], [25, 2]], a, true); });   // stalk
        p.layer(() => { half(0, skin); p.inside(() => half(2, flesh, true)); });
        p.layer(() => { p.oval(20, 24, 5 + w / 2, 4.6, b); }, true);
        p.box(17, 21, 2, 2, mix(b, WHITE, 0.45));
        drawEyes(p, 20, 9, 3, eyes);
        blush(p, "#eeb08c", 13, 6);
        drawMouth(p, 20, 14, pose.mouth);
      });
      arms(p, pose, skin, [33, 23]);
    },
    hands: (p, a) => paws(p, mix(a, "#2f5a34", 0.45), 27),
    mini(p, x, y, a, b) { p.oval(x, y - 3, 2.4, 3, a, true); p.box(x - 1, y + 2, 3, 2, b); },
  },

  boba: {
    label: "Bubble tea", special: "Bobs as he goes",
    color: "mint", eyes: "big", accent: "#ef8f9c", waist: 28, hat: [20, 6, 8, [12, 9]], face: [20, 16], book: [20, 26], nudge: -4,
    thought: "pearls", mark: ["....X..", "...X...", "XXXXXXX", ".X...X.", ".XX.XX.", "..XXX.."],   // a cup with a straw
    draw(p, { a, b, bare, eyes, pose, time }) {
      const tea = mix(a, WHITE, 0.25), glass = mix(a, WHITE, 0.82), w = pose.stuffed ? 3 : 0;
      cheer(p, pose, a, [29, 22], [37, 14]);
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { p.line([22, 9], [26, -2], 3, b); });   // straw
        p.layer(() => { p.oval(20, 10, 10 + w, 5.5, glass, true, 10); p.box(13, 7, 3, 1, WHITE); });
      });
      p.layer(() => {
        p.poly([[9 - w, 11], [32 + w, 11], [29 + w, 32], [12 - w, 32]], glass);
        p.inside(() => {
          p.box(0, 14, 44, 18, tea); p.box(26 + w, 14, 9, 18, shade(tea)); p.box(11 - w, 13, 1, 12, WHITE);
          [[13, 29], [17, 30], [21, 29], [25, 30], [28, 28], [15, 26], [24, 26]].forEach(([x, y], i) => { const at = y - 1 - (sin(time * 2 + i * 1.7) > 0.5 ? 1 : 0); p.box(x, at, 2, 2, "#4a3440"); });
        });
      });
      p.at(pose.head[0], pose.head[1], () => p.layer(() => p.round(7 - w, 10, 27 + 2 * w, 3, 1, WHITE)));   // rim
      p.at(...pose.head, () => {
        drawEyes(p, 20, 16, 4, eyes);
        blush(p, b, 19, 7);
        drawMouth(p, 20, 20, pose.mouth);
      });
      arms(p, pose, a, [31, 23]);
    },
    hands: (p, a) => paws(p, a, 27),
    mini(p, x, y, a, b) { p.line([x + 1, y - 3], [x + 2, y - 8], 1, b); p.box(x - 4, y - 4, 9, 1, WHITE); },
  },

  floppy: {
    label: "Floppy disk", special: "Remembers everything, up to 1.44 MB",
    color: "sky", eyes: "blocks", accent: "#e8836f", waist: 27, hat: [20, 5, 9, [15, 10]], face: [20, 20], book: [20, 27], nudge: -1,
    thought: "bits", mark: ["XXXXXX.", "X.XX.XX", "X....XX", "XXXXXXX", "X.....X", "X.....X"],   // a floppy disk
    draw(p, { a, b, bare, eyes, pose }) {
      const w = pose.stuffed ? 3 : 0, body = mix(a, DARK, 0.18);
      cheer(p, pose, body, [30, 21], [38, 13]);
      feet(p, body, 11, 6);
      p.at(...pose.head, () => {
        p.layer(() => { p.round(6 - w, 4, 29 + 2 * w, 25, 2, body); p.cut(() => p.poly([[31 + w, 3], [37 + w, 3], [37 + w, 9]], body)); });
        p.box(12, 4, 16, 7, "#cfd4e0"); p.box(12, 10, 16, 1, "#a9b0c2"); p.box(22, 5, 3, 4, body);   // shutter
        if (!bare) p.box(12, 4, 16, 1, "#a9b0c2");
        p.box(9, 14, 23, 14, PAPER); p.box(9, 14, 23, 2, b);   // label
        drawEyes(p, 20, 18, 5, eyes);
        drawMouth(p, 20, 22, pose.mouth);
        p.box(8 - w, 26, 1, 2, p.edge);
      });
      arms(p, pose, body, [35, 21]);
    },
    hands: (p, a) => paws(p, mix(a, DARK, 0.18), 29),
    mini(p, x, y, a) { p.box(x - 4, y - 4, 8, 3, a); p.box(x - 2, y - 4, 4, 2, "#cfd4e0"); },
  },

  teapot: {
    label: "Teapot", special: "Blows his lid when the tests pass",
    color: "mint", eyes: "happy", accent: "#f3a29a", waist: 28, hat: [20, 10, 7, [13, 7]], face: [20, 19], book: [20, 26], nudge: 0,
    thought: "cup", mark: ["...X...", "..XXX..", "XXXXX.X", "X.XXXXX", "XXXXXX.", "..XXX.."],   // a teapot
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 3 : 0;
      p.layer(() => { p.oval(7 - w, 20, 5.5, 6, a); p.cut(() => p.oval(7 - w, 20, 2.8, 3.4, a, true)); });   // handle
      if (pose.reach) limb(p, [30, 25], pose.reach, a, 4);   // his spout is what he reaches with
      else p.layer(() => p.curve([[28, 26], [33, 23], [34, 15], [38, 13], [37, 18], [36, 25], [30, 30]], a));
      const lift = pose.up ? 3 : pose.mouth === "open" ? 1 : 0;   // the lid hops when he is excited, and rattles when he talks
      if (lift) p.layer(() => p.box(14, 11 - lift, 13, lift + 2, mix(a, DARK, 0.5)));
      if (pose.up) for (const [i, x] of [11, 29, 9, 31].entries()) p.box(x + round(sin(time * 4 + i)), 8 - (i >> 1) * 4, 2, 2, "#b9bfcd");
      p.layer(() => { p.oval(20, 21, 12 + w, 10, a, false, 30); p.round(14, 30, 13, 2, 1, a); p.inside(() => { for (let x = 7; x < 34; x += 4) p.box(x, 27, 2, 2, b); p.box(13, 15, 3, 1, WHITE); }); }, true);
      p.at(...pose.head, () => {
        p.at(0, -lift, () => {
          p.layer(() => { p.oval(20, 12.5, 7.5, 2.6, a, false, 13); });
          if (bare) p.layer(() => p.oval(20, 8, 1.8, 1.8, b, true));   // its knob
        });
        drawEyes(p, 20, 17, 5, eyes);
        blush(p, b, 20, 9);
        drawMouth(p, 20, 21, pose.mouth);
      });
    },
    hands: (p, a) => paws(p, a, 29),
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 1, b); p.box(x - 2, y - 5, 5, 1, a); p.box(x + 4, y - 2, 2, 1, a); p.box(x + 5, y - 3, 1, 1, a); },
  },

  sprout: {
    label: "Potted plant", special: "Blooms when things go well",
    color: "coral", eyes: "closed", accent: "#6fae6b", waist: 28, hat: [20, 12, 9, [15, 9]], face: [20, 21], book: [20, 27], nudge: -4,
    thought: "sun", mark: [".XX.XX.", "XXX.XXX", ".XXXXX.", "...X...", ".XXXXX.", "..XXX.."],   // a plant in a pot
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 3 : 0, sad = pose.mood === "sad", sway = round(sin(time * 1.7) * 0.8), glow = (pose.glow || 0) > 0;
      cheer(p, pose, a, [29, 22], [37, 15]);
      p.at(...pose.head, () => {
        if (bare) {
          p.layer(() => {   // leaves, which hang when he is down
            p.line([20, 13], [20 + sway, 4], 2, shade(b));
            const tip = sad ? 11 : 0, mid = sad ? 5 : 3;
            p.curve([[20 + sway, 8], [14 + sway, mid + 4], [7 + sway, tip], [10 + sway, mid - 4 + (sad ? 3 : 0)], [17 + sway, mid]], b);
            p.curve([[20 + sway, 7], [26 + sway, mid + 3], [34 + sway, tip], [31 + sway, mid - 5 + (sad ? 3 : 0)], [23 + sway, mid - 1]], b);
          });
          if (glow) { p.layer(() => { for (const [x, y] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) p.oval(20 + sway + x, 1 + y, 1.8, 1.8, "#f7b2c4", true); }); p.box(19 + sway, 0, 3, 3, "#f2cf5b"); }
        } else p.layer(() => p.both(() => p.curve([[12, 13], [6, 12], [1, 7], [5, 6], [11, 9]], b)));
        p.layer(() => { p.poly([[10 - w, 17], [31 + w, 17], [28 + w, 32 - pose.head[1]], [13 - w, 32 - pose.head[1]]], a); p.inside(() => p.box(27 + w, 15, 6, 18, shade(a))); });
        p.layer(() => { p.round(7 - w, 12, 27 + 2 * w, 6, 1, a); p.inside(() => p.box(9 - w, 12, 23 + 2 * w, 1, "#6b4a3c")); });
        drawEyes(p, 20, 20, 5, eyes);
        drawMouth(p, 20, 25, pose.mouth);
      });
      arms(p, pose, a, [31, 24]);
    },
    hands: (p, a) => paws(p, a, 29),
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 3, shade(b)); p.box(x - 3, y - 7, 3, 2, b); p.box(x + 1, y - 8, 3, 2, b); },
  },

  alien: {
    label: "Alien", special: "Parked his saucer in your chat",
    color: "mint", eyes: "big", accent: "#9a86cf", floats: true, hat: [20, 5, 8, [13, 8]], face: [20, 12], book: [20, 21], nudge: -3,
    thought: "planet", mark: ["..XXX..", ".XXXXX.", "XXXXXXX", ".......", "X..X..X", "..X.X.."],   // a saucer
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, hull = mix(b, WHITE, 0.12);
      cheer(p, pose, a, [28, 20], [35, 11]);
      p.layer(() => p.oval(20, 20, 7 + w, 5, a));
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { for (const m of [-1, 1]) { p.line([20 + m * 5, 5], [20 + m * 8, -1], 1, a); p.oval(20 + m * 8, -2, 1.5, 1.5, b, true); } });   // antennas
        p.layer(() => p.curve([[13, 5], [20, 3], [27, 5], [32, 10], [28, 17], [22, 20], [18, 20], [12, 17], [8, 10]], a), true);
        drawEyes(p, 20, 10, 5, eyes);
        drawMouth(p, 20, 15, pose.mouth);
      });
      p.layer(() => {   // the saucer; its lamps go round
        p.oval(20, 25, 17 + (w ? 1 : 0), 3.8, hull); p.oval(20, 28.5, 8, 2.4, shade(hull));
        p.inside(() => p.box(4, 23, 32, 1, mix(hull, WHITE, 0.45)));
      });
      for (let i = 0; i < 5; i++) p.box(8 + i * 6 - 1, 25, 2, 2, (floor(time) + 5 - i) % 4 ? "#5d4f8c" : "#f7e07a");
      if (pose.reach) limb(p, [27, 20], pose.reach, a);
    },
    hands(p, a) { for (const x of [7, 33]) p.layer(() => p.oval(x, 26, 2, 2.2, a, true)); },
    mini(p, x, y, a, b) { p.box(x - 3, y - 6, 1, 3, a); p.box(x + 3, y - 6, 1, 3, a); p.box(x - 4, y + 3, 9, 1, b); },
  },

  astronaut: {
    label: "Astronaut", special: "Weightless, but on a line",
    color: "orange", eyes: "blocks", accent: "#5f8fc9", floats: true, hat: [20, 4, 9, [13, 9]], face: [20, 13], book: [20, 24], nudge: -3,
    thought: "comet", mark: ["......X", ".XXX.X.", "XXXXX..", "XXXXX..", "XXXXX..", ".XXX..."],   // a planet with a ring
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 7 : 0, shell = mix(a, WHITE, 0.82);
      p.layer(() => { let from = [10, 24]; for (let i = 1; i < 7; i++) { const to = [10 - i * 2, 26 + round(sin(i * 0.9 + (pose.busy ? 0 : step(time))) * 2)]; p.line(from, to, 1, b); from = to; } });   // his line
      cheer(p, pose, a, [28, 24], [36, 15], 4);
      p.layer(() => p.round(9, 18, 23, 10, 3, "#aab0c0"));   // what he carries on his back
      p.layer(() => { for (const x of [13, 22]) { p.round(x, 26, 6, 6, 2, a); p.box(x, 30, 6, 2, shell); } });
      p.layer(() => { p.round(12 - w, 20, 17 + 2 * w, 9, 4, a); p.inside(() => { p.box(16, 23, 9, 4, shell); p.box(17, 24, 2, 2, "#d9685f"); p.box(20, 24, 2, 2, b); }); }, true);
      p.at(...pose.head, () => {
        p.layer(() => { p.oval(20, 12.5, 12, 9.5, shell); p.both(() => p.round(6, 10, 3, 6, 1, b)); });
        p.layer(() => p.round(10, 6, 21, 13, 5, "#cfe8f4", true));
        p.box(12, 8, 4, 1, WHITE); p.box(12, 9, 2, 1, WHITE);
        drawEyes(p, 20, 10, 5, eyes);
        blush(p, "#f0a79a", 13, 8);
        drawMouth(p, 20, 14, pose.mouth);
      });
      if (!pose.up && !pose.hold) p.layer(() => { p.oval(10, 24, 2, 3, a, true); if (!pose.reach) p.oval(30, 24, 2, 3, a, true); }, true);
      if (pose.reach) limb(p, [29, 23], pose.reach, a);
    },
    hands(p, a) { for (const x of [7, 33]) p.layer(() => p.oval(x, 28, 2, 2.4, a, true)); },
    mini(p, x, y, a) { p.oval(x, y - 1, 4, 5, mix(a, WHITE, 0.8), true); },
    miniFace(p, x, y) { p.box(x - 3, y - 3, 7, 5, "#cfe8f4"); return p.ink; },
  },

  snowman: {
    label: "Snowman", special: "Keeps his cool",
    color: "sky", eyes: "blocks", accent: "#ec8a3e", waist: 27, hat: [20, 5, 7, [10, 8]], face: [20, 12], book: [20, 24], nudge: 0,
    thought: "flakes", mark: ["X..X..X", ".X.X.X.", "..XXX..", "XXXXXXX", "..XXX..", ".X.X.X."],   // a snowflake
    draw(p, { a, b, eyes, pose }) {
      const snow = mix(a, WHITE, 0.86), scarf = mix(a, "#2c4d8c", 0.3), stick = "#8a5f44", w = pose.stuffed ? 4 : 0;
      const twig = (from, to) => p.layer(() => { p.line(from, to, 1, stick); const m = to[0] < 20 ? -1 : 1; p.line(to, [to[0] + m, to[1] - 3], 1, stick); p.line(to, [to[0] + m * 3, to[1]], 1, stick); });
      if (pose.up) { twig([30, 22], [36, 13]); twig([10, 22], [4, 13]); } else if (!pose.hold) { twig([10, 22], [3, 18]); if (!pose.reach) twig([30, 22], [36, 18]); }
      p.layer(() => { p.oval(20, 24, 11.5 + w, 8, snow, false, 31); });
      for (const y of [24, 28]) p.box(19, y, 2, 2, p.edge);
      p.at(...pose.head, () => {
        p.layer(() => p.oval(20, 11.5, 9.5, 8, snow), true);
        drawEyes(p, 20, 7, 4, eyes);
        drawMouth(p, 20, 14, pose.mouth);
        p.poly([[19, 10], [28, 11], [28, 12], [19, 13]], b); p.box(20, 12, 6, 1, shade(b));   // a carrot
      });
      p.at(pose.head[0], min(1, pose.head[1]), () => p.layer(() => { p.round(11, 18, 19, 4, 1, scarf); p.round(12, 20, 5, 8, 1, scarf); p.box(12, 25, 5, 1, WHITE); }));
      if (pose.reach) twig([30, 22], pose.reach);
    },
    hands: (p, a) => paws(p, mix(a, "#2c4d8c", 0.3), 27),
    mini(p, x, y, a, b) { p.oval(x, y - 5, 2.4, 2.4, mix(a, WHITE, 0.8), true); p.box(x, y - 5, 3, 1, b); },
  },

  star: {
    label: "Star", special: "Fell into your chat, and stayed",
    color: "gold", eyes: "happy", accent: "#f29a7a", floats: true, hat: [20, 8, 6, [10, 9]], face: [20, 17], book: [20, 24], nudge: -4,
    thought: "notes", mark: ["...X...", "..XXX..", "XXXXXXX", ".XXXXX.", ".XXXXX.", ".X...X."],   // a star
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 2.5 : 0, glow = pose.glow || 0, lift = pose.up ? 0.22 : 0, light = mix(a, WHITE, glow > 0 ? 0.7 : glow < 0 ? 0.15 : 0.42);
      if (glow >= 0) for (const [i, [x, y]] of [[3, 5], [1, 29], [37, 31]].entries()) {   // it twinkles round him
        if (i === 2 && pose.busy) continue;
        const n = (floor(time * 2) + i) % 3 ? 1 : 0;
        p.box(x - n, y, 2 * n + 1, 1, b); p.box(x, y - n, 1, 2 * n + 1, b);
      }
      const shape = (far, near) => Array.from({ length: 10 }, (_, i) => {
        const side = i === 2 ? -lift : i === 8 ? lift : 0, u = i * PI / 5 - PI / 2 + side, r = i % 2 ? near : i || bare ? far : near + 1;
        return [20 + cos(u) * r * 1.04, 17.5 + sin(u) * r];
      });
      p.at(...pose.head, () => {
        p.layer(() => { p.curve(shape(16.5, 10 + w), a); p.inside(() => p.oval(20, 18, 8 + w, 6.5 + w / 2, light, true)); });
        drawEyes(p, 20, 15, 4, eyes);
        blush(p, b, 18, 7);
        drawMouth(p, 20, 19, pose.mouth);
      });
      if (pose.reach) limb(p, [31, 18], pose.reach, a);
    },
    hands(p, a) { for (const x of [7, 33]) p.layer(() => p.oval(x, 28, 1.8, 1.8, a, true)); },
    mini(p, x, y, a) { p.poly([[x - 2, y - 2], [x, y - 7], [x + 1, y - 7], [x + 3, y - 2]], a); p.box(x - 4, y - 1, 9, 2, a); },
  },
});

/** What each of them turns over in his mind, drawn like THOUGHTS in src/props.js: from (46, 5) to (60, 18), and again after 4 seconds. */
export const NEXT_THOUGHTS = Object.freeze({
  /** Bubbles on their way up. */
  bubbles(p, u) { [[49, 0, 2], [54, 1.3, 3], [58, 2.6, 1]].forEach(([x, from, r]) => { const y = 17 - ((u + from) % 4) * 3; p.oval(x, y, r, r, "#8cc4e2", true); p.put(x - 1, y - 1, WHITE); }); },
  /** A fish that swims past. */
  fish(p, u) { const x = 47 + round(u * 3) % 12, y = 11 + round(sin(u * PI)); p.oval(x, y, 3, 2, "#6aa3d8", true); p.poly([[x - 3, y], [x - 6, y - 2], [x - 6, y + 3]], "#6aa3d8"); p.put(x + 2, y - 1, DARK); },
  /** A fly, round and round. */
  fly(p, u) { const x = 53 + round(cos(u * PI) * 5), y = 11 + round(sin(u * 2 * PI) * 3); p.box(x - 1, y, 3, 2, "#3f4258"); const up = floor(u / 0.1) % 2; p.box(x - 2, y - 1 - up, 2, 1, "#9aa0ad"); p.box(x + 1, y - 1 - up, 2, 1, "#9aa0ad"); },
  /** A carrot, bite by bite. */
  carrot(p, u) { const left = 11 - floor(u) * 3; p.poly([[49, 8], [49 + left, 11], [49 + left, 13], [49, 15]], "#ee9a4c"); p.box(46, 9, 3, 1, "#62b37c"); p.box(46, 11, 3, 1, "#62b37c"); p.box(46, 13, 3, 1, "#62b37c"); },
  /** Bamboo, which grows while you look at it. */
  bamboo(p, u) { const n = min(4, 1 + floor(u * 1.4)); for (let i = 0; i < n; i++) { p.box(51, 15 - i * 3, 3, 2, "#62b37c"); p.box(51, 17 - i * 3, 3, 1, "#3f8a5a"); if (i % 2) p.box(54, 14 - i * 3, 4, 1, "#8fd08f"); else if (i) p.box(47, 14 - i * 3, 4, 1, "#8fd08f"); } },
  /** A peanut, up in the air and caught again. */
  peanut(p, u) { const y = 14 - round(abs(sin(u / 4 * 2 * PI)) * 6), lean = floor(u) % 2; p.oval(51, y + lean, 2.4, 2.4, "#c9925c", true); p.oval(55, y + 1 - lean, 2.8, 2.6, "#c9925c", true); p.put(51, y, "#8a5f44"); p.put(55, y + 1, "#8a5f44"); },
  /** A butterfly that will not sit still. */
  butterfly(p, u) { const x = 53 + round(sin(u * PI / 2) * 4), y = 11 + round(cos(u * PI) * 2), open = floor(u / 0.2) % 2 ? 3 : 1; p.box(x, y - 2, 1, 5, DARK); for (const m of [-1, 1]) { p.box(m < 0 ? x - open : x + 1, y - 2, open, 2, "#a48ad6"); p.box(m < 0 ? x - max(1, open - 1) : x + 1, y + 1, max(1, open - 1), 2, "#f2a0b5"); } },
  /** A fin that goes back and forth in the water. */
  fin(p, u) { const x = 52 + round(sin(u * PI / 2) * 4); p.poly([[x - 3, 14], [x, 8], [x + 1, 8], [x + 3, 14]], "#6c7690"); for (let i = 46; i < 61; i++) p.box(i, 14 + round(sin(i * 0.9 + u * PI)), 1, 2, "#6aa3d8"); },
  /** The moon, from new to full and back. */
  moon(p, u) { p.oval(53, 11, 5, 5, "#c9cde0", true); const x = 53 + round((u - 2) * 5.5); for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (i * i + j * j <= 28 && (53 + i - x) ** 2 + j * j > 28) p.put(53 + i, 11 + j, "#f2cf5b"); },
  /** Butter that melts. */
  butter(p, u) { p.round(47, 12, 13, 5, 1, "#c9925c", true); p.box(48, 12, 11, 3, "#f6dcae"); const flat = floor(u); p.box(50 - flat, 8 + flat, 6 + flat * 2, 4 - flat, "#f2cf5b"); },
  /** A bowl, still steaming. */
  bowl(p, u) { p.oval(53, 12, 6, 5, "#d9685f", true, 17); p.cut(() => p.box(46, 5, 15, 7, WHITE)); p.oval(53, 11, 5, 1.6, "#c9cde0", true); for (const x of [50, 55]) for (let i = 0; i < 3; i++) p.box(x + round(sin(u * PI + i * 1.6)), 5 + i * 2, 1, 1, "#9aa0ad"); },
  /** Two halves that find each other. */
  hearts(p, u) { const d = max(0, round(3 - u * 2)), beat = u > 2 && floor(u / 0.3) % 2 ? 1 : 0; p.art([".XX.", "XXXX", "XXXX", ".XXX", "..XX", "...X"], 49 - d, 8 - beat, "#d9685f"); p.art([".XX.", "XXXX", "XXXX", "XXX.", "XX..", "X..."], 53 + d, 8 - beat, "#e88b8b"); },
  /** Pearls that bounce, each in its own time. */
  pearls(p, u) { [48, 53, 58].forEach((x, i) => p.oval(x, 16 - round(abs(sin((u + i * 0.35) * PI)) * 8), 1.8, 1.8, "#4a3440", true)); },
  /** Ones and noughts. */
  bits(p, u) { for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { const one = (i * 5 + j * 3 + floor(u * 2)) % 7 < 3, x = 47 + i * 4, y = 5 + j * 5; if (one) p.box(x + 1, y, 1, 4, "#59627c"); else { p.box(x, y, 3, 4, "#8d98b5"); p.box(x + 1, y + 1, 1, 2, WHITE); } } },
  /** A cup that fills up. */
  cup(p, u) { const h = min(6, floor(u * 2.2)); p.box(48, 9, 9, 8, "#c9cde0"); p.box(57, 10, 2, 1, "#c9cde0"); p.box(58, 10, 1, 4, "#c9cde0"); p.box(57, 13, 2, 1, "#c9cde0"); p.box(49, 9, 7, 7, WHITE); p.box(49, 16 - h, 7, h, "#b9793f"); if (h < 6) p.box(52, 5, 1, 11 - h, "#b9793f"); },
  /** The sun, coming up. */
  sun(p, u) { const y = 17 - min(6, floor(u * 3)); p.oval(53, y, 3, 3, "#f2cf5b", true); if (u > 2) for (const [x, dy] of [[-5, 0], [5, 0], [0, -5], [-4, -4], [4, -4]]) p.put(53 + x, y + dy, "#ee9a4c"); p.box(46, 16, 15, 2, "#8fd08f"); },
  /** A planet, and the moon that goes round it. */
  planet(p, u) { const x = 53 + round(cos(u * PI / 2) * 7), y = 11 + round(sin(u * PI / 2) * 2), behind = sin(u * PI / 2) < 0; const moon = () => p.box(x - 1, y - 1, 2, 2, "#59627c"); if (behind) moon(); p.oval(53, 11, 4, 4, "#ee9a4c", true); p.box(50, 10, 6, 1, "#d97f35"); p.box(51, 13, 5, 1, "#d97f35"); if (!behind) moon(); },
  /** A comet, now and then. */
  comet(p, u) { for (const [x, y] of [[47, 8], [58, 6], [50, 16], [59, 15]]) p.put(x, y, "#9aa0ad"); const k = (u % 2) * 9; if (k < 13) for (let i = 0; i < 6; i++) { const x = round(47 + k - i), y = round(6 + k * 0.7 - i * 0.7); if (x > 46 && x < 61 && y > 4 && y < 18) p.box(x, y, i ? 1 : 2, i ? 1 : 2, i ? "#f7dc9a" : "#dfa53c"); } },
  /** Snow, no two flakes alike. */
  flakes(p, u) { [[48, 0], [53, 1.6], [58, 2.9]].forEach(([x, from], i) => { const y = 5 + round(((u + from) % 4) * 3); p.box(x - 1, y, 3, 1, "#6aa3d8"); p.box(x, y - 1, 1, 3, "#6aa3d8"); if (i === 1) for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) p.put(x + dx, y + dy, "#8cc4e2"); }); },
  /** A tune he cannot get out of his head. */
  notes(p, u) { [[48, 0], [54, 1]].forEach(([x, i]) => { const y = 14 - round(abs(sin((u + i * 0.5) * PI / 2)) * 3); p.oval(x, y, 1.5, 1.2, "#59627c", true); p.box(x + 1, y - 7, 1, 7, "#59627c"); p.box(x + 2, y - 7 + i, 2, 2, "#59627c"); }); },
});
