/**
 * The third round: tech guys. None of these is in the app. They are drawn as
 * those in next-guys.js are, and one that is picked moves over in the same way,
 * as one from here has: the game handheld is in src/guys.js.
 */
import { PAPER, WHITE, mix, shade } from "../src/pen.js";
import { drawEyes, drawMouth } from "../src/wardrobe.js";
import { DARK, arms, blush, cheer, feet, limb, paws, step } from "./next-guys.js";

const { sin, round, floor, min } = Math;
const METAL = "#cfd4e0", METAL_LOW = "#a4abbe", GOLD = "#e8bf55", GLASS = "#2c3350", GLOW = "#9fe3d2";

/** Whether he has nothing else to do: then his small lights and parts move. */
const isIdle = pose => !pose.busy && !pose.hold && !pose.up;
/** A face made of light, on a dark screen. */
const lit = (p, x, y, gap, eyes, mouth, light, down = 4) => { drawEyes(p, x, y, gap, eyes, light, true); drawMouth(p, x, y + down, mouth, light); };

export const TECH = Object.freeze({
  floppy: {
    label: "Floppy disk", special: "Still the save button", color: "sky", eyes: "blocks", accent: "#f08a6e", waist: 28, hat: [20, 4, 9, [14, 10]], face: [20, 19], book: [20, 27], nudge: -1,
    thought: "saving", mark: ["XXXXXX.", "X.XX.XX", "X....XX", "XXXXXXX", "X.....X", "X.....X"],   // himself
    draw(p, { a, b, eyes, pose }) {
      const w = pose.stuffed ? 3 : 0, body = mix(a, "#2a3f78", 0.38), up = pose.hold ? 1 : 0, open = pose.up ? 5 : pose.mouth === "open" ? 3 : 0;
      cheer(p, pose, body, [31, 20], [39, 11]);
      feet(p, shade(body), 10, 7);
      p.at(...pose.head, () => {
        p.layer(() => {
          p.round(5 - w, 3, 31 + 2 * w, 27, 2, body);
          p.cut(() => p.poly([[31 + w, 2], [37 + w, 2], [37 + w, 8]], body));   // the corner that says which way up he goes
          p.inside(() => { p.box(6 - w, 4, 1, 22, mix(body, WHITE, 0.3)); p.box(7 - w, 26, 2, 2, DARK); p.box(32 + w, 26, 2, 2, DARK); });
        });
        p.box(11, 3, 18, 8, shade(shade(body)));   // the slot his shutter slides in: it opens when he is excited
        p.box(11, 3, 15 - open, 8, METAL); p.box(11, 10, 15 - open, 1, METAL_LOW); p.box(25 - open, 3, 1, 8, METAL_LOW);
        if (open < 5) p.box(20 - open, 4, 3, 5, shade(shade(body)));
        p.box(8, 13, 25, 16, PAPER); p.box(8, 13, 25, 2, b); p.box(8, 28, 25, 1, shade(PAPER));   // his label is his face
        drawEyes(p, 20, 18 - up, 5, eyes);
        blush(p, mix(b, PAPER, 0.35), 22 - up, 9);
        drawMouth(p, 20, 23 - 2 * up, pose.mouth);
      });
      arms(p, pose, body, [36, 21], 1.8, 2.6);
    },
    hands: (p, a) => paws(p, mix(a, "#2a3f78", 0.38), 29),
    mini(p, x, y, a) { p.box(x - 4, y - 5, 8, 3, mix(a, "#2a3f78", 0.38)); p.box(x - 2, y - 5, 4, 2, METAL); },
  },

  computer: {
    label: "Old computer", special: "Works on his machine", color: "gold", eyes: "blocks", accent: "#e8836f", waist: 28, hat: [20, 3, 9, [13, 9]], face: [20, 12], book: [20, 26], nudge: -2,
    thought: "cursor", mark: ["XXXXXXX", "X.....X", "X.X.X.X", "X.....X", "XXXXXXX", ".XXXXX."],   // himself
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, beige = mix(a, "#efe6d2", 0.72), low = shade(beige), sad = pose.mood === "sad", glass = sad ? "#2b4fa8" : GLASS;   // blue, on a bad day
      cheer(p, pose, beige, [31, 20], [38, 11]);
      feet(p, shade(low), 11, 7);
      p.at(...pose.head, () => {
        p.layer(() => { p.round(7 - w, 2, 27 + 2 * w, 25, 3, beige); p.inside(() => { p.box(8 - w, 3, 25 + 2 * w, 1, mix(beige, WHITE, 0.6)); p.box(6 - w, 21, 29 + 2 * w, 1, low); }); });
        p.round(10 - w / 2, 5, 21 + w, 15, 3, low, true); p.round(11 - w / 2, 6, 19 + w, 13, 2, glass, true);
        p.box(13 - w / 2, 7, 3, 1, mix(glass, WHITE, 0.35)); p.box(13 - w / 2, 8, 1, 2, mix(glass, WHITE, 0.35));   // a gleam
        lit(p, 20, 10, 5, eyes, pose.mouth, sad ? WHITE : GLOW);
        p.box(22, 23, 9, 1, shade(shade(low))); p.box(22, 24, 9, 1, mix(beige, WHITE, 0.5));   // the slot for a disk
        const on = !sad && (pose.busy || pose.hold ? floor(time * 4) % 2 : 1); p.box(10, 23, 2, 2, on ? "#58b97d" : shade(shade(low)));   // his light, which flickers while he works
        p.box(14, 23, 3, 1, b);
      });
      p.layer(() => { p.round(11 - w, 27, 19 + 2 * w, 3, 1, low, true); });
      arms(p, pose, beige, [34, 21], 1.8, 2.8);
    },
    hands: (p, a) => paws(p, mix(a, "#efe6d2", 0.72), 28),
    mini(p, x, y, a) { p.box(x - 4, y - 5, 9, 2, mix(a, "#efe6d2", 0.72)); },
    miniFace(p, x, y) { p.box(x - 3, y - 2, 7, 5, GLASS); return GLOW; },
  },

  chip: {
    label: "Chip", special: "Thinks in ones and zeros", color: "mint", eyes: "blocks", accent: GOLD, waist: 28, hat: [20, 5, 8, [12, 10]], face: [20, 15], book: [20, 25], nudge: -2,
    thought: "bits", mark: [".X.X.X.", "XXXXXXX", ".X...X.", "XX...XX", ".XXXXX.", "XX.X.XX"],   // himself
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 3 : 0, board = mix(a, "#1f6b5c", 0.42), die = "#343a56", pulse = pose.glow > 0 || pose.busy || pose.hold ? floor(time * 4) % 4 : isIdle(pose) ? floor(time) % 4 : -1;
      cheer(p, pose, b, [30, 20], [38, 11], 2);
      p.layer(() => { for (const x of [12, 25]) { p.box(x, 27, 3, 4, b); p.box(x - 1, 30, 5, 2, b); } });   // he stands on two of his pins
      p.at(...pose.head, () => {
        p.layer(() => {
          for (const at of [12, 16, 20, 24, 28]) if (bare || at < 14 || at > 26) p.box(at - 1 + (at > 20 ? 1 : 0), 2, 2, 4, b);
          for (const y of [9, 13, 17]) { p.box(4 - w, y, 5, 2, b); p.box(32 + w, y, 5, 2, b); }
        });
        p.layer(() => { p.round(7 - w, 5, 27 + 2 * w, 23, 2, board); p.inside(() => p.box(8 - w, 6, 25 + 2 * w, 1, mix(board, WHITE, 0.35))); });
        p.round(10 - w, 8, 21 + 2 * w, 17, 2, die, true); p.box(11 - w, 9, 1, 1, b);
        [[9 - w, 10], [32 + w, 14], [9 - w, 20], [32 + w, 22]].forEach(([x, y], i) => p.box(x - 1, y, 2, 2, i === pulse ? WHITE : mix(board, b, 0.45)));   // a signal, going round
        lit(p, 20, 13, 5, eyes, pose.mouth, mix(b, WHITE, 0.45), 5);
      });
      if (!pose.up && !pose.hold) p.layer(() => { p.line([7 - w, 22], [4 - w, 25], 2, b); if (!pose.reach) p.line([33 + w, 22], [36 + w, 25], 2, b); });
      if (pose.reach) limb(p, [33, 22], pose.reach, b, 2);
    },
    hands: p => paws(p, GOLD, 27),
    mini(p, x, y, a, b) { for (const dx of [-3, 0, 3]) p.box(x + dx, y - 6, 1, 3, b); },
    miniFace(p, x, y) { p.box(x - 3, y - 2, 7, 5, "#343a56"); return "#f3dc9d"; },
  },

  server: {
    label: "Server", special: "Up for 1,204 days", color: "silver", eyes: "blocks", accent: "#58b97d", waist: 28, hat: [20, 3, 9, [13, 8]], face: [20, 9], book: [20, 26], nudge: -3,
    thought: "uptime", mark: ["XXXXXXX", "X.X...X", "XXXXXXX", "X.X...X", "XXXXXXX", ".X...X."],   // himself
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, rack = mix(a, "#4a5272", 0.62), sad = pose.mood === "sad", works = pose.busy || pose.hold;
      cheer(p, pose, rack, [30, 19], [37, 10]);
      feet(p, shade(shade(rack)), 11, 6);
      p.at(...pose.head, () => {
        p.layer(() => { p.round(8 - w, 2, 25 + 2 * w, 28, 2, rack); p.inside(() => p.box(9 - w, 3, 23 + 2 * w, 1, mix(rack, WHITE, 0.4))); });
        p.round(10 - w, 5, 21 + 2 * w, 11, 1, GLASS, true);
        lit(p, 20, 8, 5, eyes, pose.mouth, sad ? "#f3a29a" : mix(b, WHITE, 0.5));
        for (const [i, y] of [18, 23].entries()) {   // two drives, with lights that blink while he works
          const jolt = pose.up && !i ? 1 : 0;
          p.round(10 - w - jolt, y, 21 + 2 * w, 4, 1, mix(rack, WHITE, 0.22), true); p.box(10 - w - jolt, y + 3, 20 + 2 * w, 1, shade(rack));
          for (let k = 0; k < 3; k++) { const on = sad ? k === 0 : (floor(works || pose.up ? time * 4 : time) + k + i) % 3 > 0; p.box(12 - w + k * 3 - jolt, y + 1, 2, 1, on ? (sad ? "#e0635a" : b) : shade(shade(rack))); }
          p.box(23 + w - jolt, y + 1, 6, 1, shade(shade(rack)));
        }
      });
      if (sad && isIdle(pose)) for (const [x, y] of [[30, -3], [32, -6]]) p.oval(x, y + floor(time * 2) % 2, 1.4, 1.2, "#b4b5c6", true);   // smoke
      arms(p, pose, rack, [33, 20], 1.8, 2.8);
    },
    hands: (p, a) => paws(p, mix(a, "#4a5272", 0.62), 28),
    mini(p, x, y, a, b) { p.box(x - 3, y - 5, 7, 2, mix(a, "#4a5272", 0.62)); p.box(x - 2, y - 5, 1, 1, b); p.box(x, y - 5, 1, 1, b); },
  },

  mouse: {
    label: "Mouse", special: "Click him", color: "silver", eyes: "blocks", accent: "#e8836f", waist: 27, hat: [20, 6, 8, [11, 9]], face: [20, 19], book: [20, 27], nudge: -3,
    thought: "pointer", mark: ["X......", "XX.....", "XXX....", "XXXX...", "XX.....", "..X...."],   // a pointer
    draw(p, { a, b, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, body = mix(a, WHITE, 0.45), swing = pose.busy ? 0 : round(sin(step(time))), click = pose.up || pose.mouth === "open" || (isIdle(pose) && floor(time / 0.4) % 8 === 0) ? 1 : 0;
      cheer(p, pose, body, [30, 21], [38, 12]);
      feet(p, shade(shade(a)), 11, 7);
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { p.line([20, 5], [20, 1], 1, shade(shade(a))); p.line([20, 1], [23 + swing, -2], 1, shade(shade(a))); p.line([23 + swing, -2], [28 + swing, -1], 1, shade(shade(a))); p.box(28 + swing, -2, 3, 3, METAL_LOW); });   // his cable, and its plug
        p.layer(() => {
          p.oval(20, 17.5, 12 + w, 13, body);
          p.inside(() => { p.box(0, 13, 41, 1, shade(shade(body))); p.box(20, 0, 1, 13, shade(shade(body))); if (click) p.box(0, 3, 20, 10, mix(body, b, 0.4)); });   // two buttons, and the left one is for clicking
        });
        p.layer(() => p.round(19, 6, 3, 6, 1, b, true)); p.box(19, 7 + (pose.hold || pose.busy ? floor(time * 4) % 3 : 1), 3, 1, shade(shade(b)));   // his wheel
        drawEyes(p, 20, 17, 5, eyes);
        blush(p, mix(b, body, 0.45), 21, 8);
        drawMouth(p, 20, 22, pose.mouth);
      });
      arms(p, pose, body, [32, 22], 1.8, 2.6);
    },
    hands: (p, a) => paws(p, mix(a, WHITE, 0.45), 29),
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 4, shade(a)); p.box(x, y - 3, 1, 2, b); },
  },

  usb: {
    label: "USB stick", special: "Never the right way up", color: "orange", eyes: "happy", accent: METAL, waist: 28, hat: [20, 9, 8, [11, 7]], face: [20, 17], book: [20, 26], nudge: -4,
    thought: "flip", mark: ["...X...", "..XXX..", "X..X..X", "XX.X.XX", ".XXXXX.", "...X..."],   // a trident, more or less
    draw(p, { a, bare, eyes, pose, time }) {
      const w = pose.stuffed ? 4 : 0, dark = shade(shade(a)), blink = pose.up ? 1 : floor(time) % 2;
      cheer(p, pose, a, [29, 21], [37, 12]);
      feet(p, dark, 12, 6);
      p.at(...pose.head, () => {
        if (bare) {   // his plug; a hat goes over it
          p.layer(() => { p.box(13, 0, 15, 10, METAL); p.inside(() => { p.box(26, 0, 2, 10, METAL_LOW); p.box(13, 0, 15, 1, WHITE); }); });
          for (const x of [15, 22]) p.box(x, 3, 3, 3, GLASS);
        }
        p.layer(() => { p.round(9 - w, 9, 23 + 2 * w, 21, 4, a); p.inside(() => { p.box(0, 9, 41, 2, dark); p.box(11 - w, 13, 1, 9, mix(a, WHITE, 0.5)); }); });
        drawEyes(p, 20, 15, 5, eyes);
        blush(p, mix(a, "#e0635a", 0.45), 19, 8);
        drawMouth(p, 20, 20, pose.mouth);
        p.box(19, 26, 3, 2, pose.mood === "sad" ? "#e0635a" : blink ? "#9ff0c0" : dark);   // his light
      });
      arms(p, pose, a, [32, 22]);
    },
    hands: (p, a) => paws(p, a, 28),
    mini(p, x, y) { p.box(x - 2, y - 7, 5, 4, METAL); p.box(x - 1, y - 6, 1, 1, GLASS); p.box(x + 1, y - 6, 1, 1, GLASS); },
  },

  cassette: {
    label: "Cassette", special: "Has a side B", color: "coral", eyes: "blocks", accent: "#f7d98a", waist: 28, hat: [20, 6, 9, [10, 9]], face: [20, 16], book: [20, 26], nudge: 0,
    thought: "notes", mark: ["XXXXXXX", "X.....X", "X.X.X.X", "X.....X", "XXXXXXX", ".X...X."],   // himself
    draw(p, { a, b, eyes, pose, time }) {
      const w = pose.stuffed ? 2 : 0, dark = shade(shade(a)), turn = floor((pose.busy || pose.hold ? time / 2 : time) * 2) % 2;
      cheer(p, pose, a, [32, 20], [39, 11]);
      feet(p, dark, 11, 7);
      p.at(...pose.head, () => {
        p.layer(() => {
          p.round(3 - w, 5, 35 + 2 * w, 24, 3, a);
          p.inside(() => { p.poly([[10, 25], [31, 25], [33, 30], [8, 30]], dark); for (const x of [5 - w, 34 + w]) for (const y of [7, 26]) p.box(x, y, 1, 1, dark); });
        });
        p.round(6 - w, 8, 29 + 2 * w, 16, 2, PAPER, true); p.box(6 - w, 10, 29 + 2 * w, 1, b); p.box(6 - w, 12, 29 + 2 * w, 1, mix(a, PAPER, 0.35));   // his label
        // The two reels are his eyes' own rims, and they turn.
        p.round(9, 12, 23, 9, 4, GLASS, true);
        p.both(() => { p.oval(14, 16, 3.2, 3.2, "#e3e8f3", true); if (eyes.mood !== "sad") for (const [dx, dy] of turn ? [[-3, 0], [3, 0], [0, -3], [0, 3]] : [[-2, -2], [2, -2], [-2, 2], [2, 2]]) p.put(14 + dx, 16 + dy, METAL_LOW); });
        drawEyes(p, 20, 15, 5, eyes);
        drawMouth(p, 20, 17, pose.mouth, b);
        for (const x of [15, 20, 25]) p.box(x, 27, 1, 1, mix(a, WHITE, 0.4));
      });
      arms(p, pose, a, [37, 20], 1.6, 2.6);
    },
    hands: (p, a) => paws(p, a, 28),
    mini(p, x, y, a, b) { p.box(x - 4, y - 5, 9, 2, a); p.box(x - 3, y - 4, 7, 1, b); },
  },
});

/** What they turn over in their minds; see NEXT_THOUGHTS in next-guys.js, which has two more that they use. */
export const TECH_THOUGHTS = Object.freeze({
  /** A bar that fills up, and waits a moment at the end. */
  saving(p, u) { p.box(46, 9, 15, 5, "#59627c"); p.box(47, 10, 13, 3, WHITE); p.box(47, 10, min(13, floor(u * 4.5)), 3, "#62b37c"); },
  /** A prompt, and what he types there. */
  cursor(p, u) { p.box(46, 6, 15, 11, GLASS); p.art(["X..", ".X.", "X.."], 48, 9, GLOW); const n = min(3, floor(u)); for (let i = 0; i < n; i++) p.box(52 + i * 2, 11, 1, 1, GLOW); if (floor(u * 2) % 2) p.box(52 + n * 2, 9, 2, 3, GLOW); },
  /** A line that goes on and on, with a beat in it. */
  uptime(p, u) { const beat = [0, 0, -2, -5, 4, 1, 0, 0], n = min(14, floor(u * 5)); for (let i = 1; i < n; i++) p.line([46 + i, 12 + (beat[i - 4] ?? 0)], [47 + i, 12 + (beat[i - 3] ?? 0)], 1, "#62b37c"); },
  /** A pointer that goes over, and clicks. */
  pointer(p, u) { const k = min(1, u / 1.6), x = 47 + round(k * 6), y = 12 - round(k * 5), hit = u > 1.8 && u < 2.6; p.art(["X....", "XX...", "XXX..", "XXXX.", "XXXXX", "XX...", "X...."], x, y + (hit ? 1 : 0), "#3f4258"); if (hit) for (const [dx, dy] of [[-2, 0], [0, -2], [-2, -2]]) p.put(x + dx, y + dy + 1, "#ee9a4c"); },
  /** It does not fit. The other way round, then. It does not fit. */
  flip(p, u) { const n = floor(u) % 4, up = n % 2, near = u % 1 > 0.4 && u % 1 < 0.7 ? 1 : 0; p.box(58, 7, 3, 9, "#59627c"); p.box(58, 9, 2, 5, WHITE); p.box(46 + near, 9, 5, 5, "#ee9a4c"); p.box(51 + near, 9, 5, 5, METAL); p.box(52 + near, up ? 10 : 12, 3, 1, "#59627c"); if (near) p.put(57, 6, "#d9685f"); },
});
