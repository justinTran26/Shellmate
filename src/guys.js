/**
 * The guys. Each one is drawn from the same kit (pen.js) in whatever
 * colour, eyes and hat he was given, and in whatever pose the scene asks for
 * (scenes.js). Keys match the ids in appearance.js.
 *
 * A pose, all of it optional:
 *   mood    "happy", "sad" or "shut": what his eyes do, whatever their style
 *   look    [x, y], -1..1: where he looks
 *   mouth   "smile" (the default), "flat", "open", "sad" or "none"
 *   head    [x, y]: his head moved by so many pixels
 *   reach   [x, y]: his near hand is there, on whatever he is using (drawn by arm(), in front of it)
 *   wave    0..1: that hand is in the air instead, and this is how far through a wave it is
 *   up      true: both hands in the air
 *   far     0..1: only the other one is, and waves
 *   hold    true: his hands are on something in front of him (drawn by hands())
 *   glow    -1 dim, 0, 1 bright: the wisp's light, the robot's lamp, and what the sprout blooms by
 *   awake   true: his eyes are open, even in a style that rests closed
 *   asleep  true: he sleeps, which the game shows on his screen
 *   busy    set by render.js: there is a prop beside him
 *   stuffed set by render.js: his context is nearly full, and so is he
 */
import { WHITE, mix, shade } from "./pen.js";
import { drawEyes, drawMouth } from "./wardrobe.js";

/**
 * How long an arm can get: this many pixels from his shoulder to the middle of his hand, and never more, whoever he is and
 * whatever he does. He has short arms: what he uses is close to him, and he does not stretch for it.
 */
export const ARM = 8;
/** Where his hand gets when he goes for (x, y): there, or as far that way as his arm is long. */
export function handAt({ shoulder: [sx, sy] }, [x, y]) {
  const k = Math.min(1, ARM / (Math.hypot(x - sx, y - sy) || 1));
  return [sx + Math.trunc((x - sx) * k), sy + Math.trunc((y - sy) * k)];
}
/** A short arm, round at the end. It grows out of him without a line between the two. */
const limb = (p, from, to, c, paw = c) => p.layer(() => { p.line(from, to, 4, c); p.oval(Math.round(to[0]), Math.round(to[1]), 2, 2, paw, true); }, true);
/** Which hands are in the air: 1 for the near one, -1 for the far one, and how far through a wave. */
const raised = pose => [...(pose.up ? [[1, 1]] : pose.wave !== undefined ? [[1, pose.wave]] : []), ...(pose.up ? [[-1, 1]] : pose.far !== undefined ? [[-1, pose.far]] : [])];
/** A hand in the air, seen from the shoulder it belongs to: out to that side, and at the top of a wave (`k` 1) higher up. */
const inAir = ([x, y], m, k) => [x + m * (6.5 - 1.5 * k), y - 4 - 2 * k];
/** Arms in the air. Drawn before his body, so that they come from behind it. (x, y) is his right shoulder. */
const cheer = (p, pose, c, [x, y], paw = c) => { for (const [m, k] of raised(pose)) { const from = [20 + m * (x - 20), y]; limb(p, from, inAir(from, m, k), c, paw); } };
/** His arms at his sides: both, or the one that has nothing to do. */
const arms = (p, pose, c, [x, y], rx = 1.5, ry = 2.2) => {
  if (!pose.up && !pose.hold) p.layer(() => { if (pose.far === undefined) p.oval(40 - x, y, rx, ry, c, true); if (!pose.reach && pose.wave === undefined) p.oval(x, y, rx, ry, c, true); }, true);
};
/** His hands over the edge of a book. */
const paws = (p, c, y = 26) => { for (const x of [8, 33]) p.layer(() => p.round(x - 2, y, 4, 4, 1, c, true)); };
/** -1, 0 or 1: a sway that takes a step a second, or every two while he works. A smooth one makes his longest animations too big for the app. */
const sway = (time, isBusy) => [0, 1, 0, -1][Math.floor(isBusy ? time / 2 : time) & 3];

const DARK = "#14122a";
/** The penguin's back and flippers: nearly black, with some of his colour in it. */
const coatOf = a => mix(a, DARK, 0.74);
/** The meerkat is the colour of sand, warmed by the colour he is given. His ears, his paws and the end of his tail are dark. */
const BROWN = "#6b4a3c", ROSY = "#f59a90";
const furOf = a => mix(a, "#dcb48a", 0.55), tipOf = a => mix(furOf(a), BROWN, 0.72);

/**
 * Every guy has:
 *   color, eyes   how he comes, until you change it
 *   accent        his second colour
 *   floats        he hovers; the others stand, and breathe by dropping row `waist`
 *   hat           where one sits: [x, y, half its width, [ear x, ear y]]
 *   face          the middle of it: [x, y]
 *   book          where he holds one
 *   lift          optional: how far he comes up to see over it, if his face is low
 *   shoulder      where his near arm begins; for one whose hands float, where it would
 *   nudge         how far props move towards him, so that his arm, which is short (see ARM), gets to them
 *   edge          how far his head comes to the right
 *   thought       what he turns over in his mind while he thinks: one of THOUGHTS in props.js
 *   mark          what is on his mug, in rows of pixels: up to 7 wide and 6 high
 *   draw(p, { a, b, bare, eyes, pose, time })   a and b are his two colours; bare: nothing is on top of his head
 *   arm(p, a, to, drop)   his near arm, with the hand at `to`; `drop`: he has breathed out, and his shoulder is that much lower
 *   hands(p, a)   his hands, over a thing he is holding
 *   mini(p, x, y, a, b)       what sits on top of a helper's head
 *   miniFace(p, x, y, a, b)   optional: a helper's face; returns the colour of its eyes
 */
export const GUYS = Object.freeze({
  robot: {
    color: "silver", eyes: "blocks", accent: "#f0a35c", floats: true, hat: [20, 7, 8, [14, 8]], face: [20, 14], book: [20, 25], shoulder: [31, 22], nudge: -6, edge: 34,
    thought: "gears", mark: ["...XX.", "..XX..", ".XXXX.", "...XX.", "..XX..", "..X..."],   // a bolt
    draw(p, { a, b, bare, eyes, pose }) {
      const sad = pose.mood === "sad", screen = "#3a4260", light = sad ? "#7da9ad" : "#9fe3d2";
      const lamp = sad ? shade(shade(b)) : pose.glow > 0 ? mix(b, WHITE, 0.4) : b;   // it goes out when he is down, and lights up when he is pleased
      if (!pose.hold) {
        this.arm(p, a, pose.up ? [3.5, 10] : pose.far !== undefined ? [3, 15 - pose.far * 4] : [5.5, 23]);
        if (!pose.reach) this.arm(p, a, pose.up ? [36.5, 10] : pose.wave !== undefined ? [37, 15 - pose.wave * 4] : [34.5, 23]);
      }
      p.layer(() => { if (pose.stuffed) p.round(11, 21, 19, 8, 4, a); else p.round(13, 22, 15, 6, 3, a); p.round(16, 27, 9, 3, 1, b, true); });
      p.at(...pose.head, () => {
        if (bare) p.layer(() => {   // his antenna, which hangs when he is down
          if (sad) { p.line([20, 7], [23, 5], 1, a); p.oval(25, 5, 1.4, 1.4, lamp, true); } else { p.box(20, 4, 1, 4, a); p.oval(20, 3, 1.4, 1.4, lamp, true); }
        });
        p.layer(() => { p.round(7, 7, 27, 16, 5, a); p.inside(() => p.box(11, 8, 4, 1, WHITE)); });
        p.round(10, 10, 21, 10, 3, screen, true);
        drawEyes(p, 20, 13, 5, eyes, light, true);
        drawMouth(p, 20, 17, pose.mouth, light);
      });
    },
    arm(p, a, [x, y]) { p.layer(() => p.oval(x, y, 2, 3, a, true)); },   // his hands float, like the rest of him
    hands(p, a) { for (const x of [7, 33]) this.arm(p, a, [x, 28]); },
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 3, a); p.box(x - 1, y - 8, 3, 2, b); },
    miniFace(p, x, y) { p.box(x - 2, y - 2, 5, 4, "#3a4260"); return "#9fe3d2"; },
  },

  dino: {
    color: "sky", eyes: "blocks", accent: "#e48a62", waist: 27, hat: [20, 7, 7, [12, 7]], face: [20, 14], book: [20, 23], shoulder: [28, 24], nudge: -9, edge: 33,
    thought: "blocks", mark: ["X..X..X", ".X.X.X.", ".XXXXX.", "..XXX..", "...X..."],   // a footprint
    draw(p, { a, b, bare, eyes, pose, time }) {
      const s = sway(time, pose.busy), claw = "#f6e6b8", up = pose.hold ? 1 : 0;   // up: so that his mouth clears his book
      p.layer(() => p.curve([[17, 26], [10, 26], [5, 22], [3 + s, 16], [0 + s, 20], [2, 27], [8, 31], [16, 31]], a));   // his tail
      cheer(p, pose, a, [30, 23]);
      p.at(...pose.head, () => p.layer(() => {   // spikes; a hat leaves only the two at the sides
        if (bare) {
          p.box(20, 1, 1, 2, b); p.box(19, 3, 3, 2, b); p.box(18, 5, 5, 2, b);
          p.both(() => { p.box(13, 3, 1, 2, b); p.box(12, 5, 3, 4, b); });
        } else p.both(() => { p.box(7, 6, 1, 2, b); p.box(7, 8, 3, 4, b); });
      }));
      p.layer(() => {
        p.oval(20, 24, pose.stuffed ? 11 : 8.5, 7, a);
        for (const x of [11, 23]) p.round(x, 29, 7, 3, 1, a, true);   // feet
        p.inside(() => p.oval(20, 28, pose.stuffed ? 7 : 5, pose.stuffed ? 7 : 6, claw, true));
      });
      p.both(() => { p.box(11, 28, 5, 1, shade(a)); for (const x of [11, 13, 15]) p.put(x, 31, claw); });   // the tops of his feet, and his claws
      p.at(...pose.head, () => {
        p.layer(() => { p.oval(20, 14, 12, 8, a); p.inside(() => p.oval(20, 19, 8, 4, mix(a, WHITE, 0.35), true)); }, true);
        p.both(() => p.put(18, 15 - up, shade(shade(a))));   // nostrils
        drawEyes(p, 20, 11 - up, 6, eyes);
        drawMouth(p, 20, 18 - 2 * up, pose.mouth);
      });
      arms(p, pose, a, [28, 25], 1.4, 1.8);
    },
    arm: (p, a, to, drop) => limb(p, [28, 24 + drop], to, a),
    hands: (p, a) => paws(p, a),
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 2, b); p.box(x - 3, y - 5, 1, 2, b); p.box(x + 3, y - 5, 1, 2, b); },
  },

  cat: {
    color: "orange", eyes: "closed", accent: "#fff3e0", waist: 27, hat: [28, 9, 6, [9, 6]], face: [28, 15], book: [29, 25], shoulder: [33, 26], nudge: -4, edge: 37,
    thought: "yarn", mark: [".XXX..X", "XXXXXXX", "XXXXXXX", ".XXX..X"],   // a fish
    draw(p, { a, b, bare, eyes, pose, time }) {
      const stripe = shade(shade(a)), sad = pose.mood === "sad", sway = Math.round(Math.sin(time * 1.7)), drop = sad ? 5 : 0;
      p.layer(() => p.curve([[9, 24], [4, 20], [2 + sway, 13 + drop], [3 + sway * 2, 7 + drop], [6 + sway * 2, 7 + drop], [6 + sway, 13 + drop], [8, 18], [13, 20]], a));   // tail
      p.layer(() => {
        const top = pose.stuffed ? 14 : 17, wide = pose.stuffed ? 1 : 0;
        p.round(4 - wide, top, 29 + 2 * wide, 32 - top, pose.stuffed ? 8 : 7, a);
        p.inside(() => { for (const x of [9, 13, 17]) p.box(x, top, 1, 5, stripe); p.round(18, 29, 15, 4, 1, b, true); });
      }, true);
      for (const [m, k] of raised(pose)) { const from = m < 0 ? [21, 21] : [35, 23]; limb(p, from, inAir(from, m, k), a); }   // from behind his head
      p.at(...pose.head, () => {
        p.layer(() => {
          // Ears: up, folded out when he is down, and spread to the sides under a hat.
          const [x, y] = bare ? (sad ? [20, 9] : [21, 5]) : sad ? [16, 9] : [17, 5];
          p.poly([[20, 15], [x, y], [x + 1, y], [28, 11]], a); p.poly([[36, 15], [56 - x, y], [55 - x, y], [28, 11]], a);
          p.oval(28, 16, 9, 7, a);
          p.inside(() => p.oval(28, 20, 5, 3, b, true));
        }, true);
        if (bare) {
          if (!sad) for (const m of [-1, 1]) for (const [dx, y] of [[6, 8], [6, 9], [5, 9]]) p.put(28 + m * dx, y, "#d98a80");   // inside his ears
          for (const x of [26, 28, 30]) p.box(x, 10, 1, x === 28 ? 3 : 2, stripe);   // and three stripes between them
        }
        drawEyes(p, 28, 13, 4, eyes);
        p.put(28, 18, "#c4707c");   // nose
        if (pose.mouth === "open") p.box(27, 19, 3, 2, p.ink);
        else if (pose.mouth === "flat") p.box(27, 20, 3, 1, p.ink);
        else if (pose.mouth === "sad") { p.box(27, 19, 3, 1, p.ink); p.put(26, 20, p.ink); p.put(30, 20, p.ink); }
        else if (pose.mouth !== "none") { for (const x of [26, 28, 30]) p.put(x, 19, p.ink); for (const x of [27, 29]) p.put(x, 20, p.ink); }
      });
    },
    arm: (p, a, to) => limb(p, [33, 26], to, a),
    hands(p, a) { for (const x of [17, 42]) p.layer(() => p.round(x - 2, 28, 4, 4, 1, a, true)); },
    mini(p, x, y, a) { for (const m of [-1, 1]) { p.put(x + m * 3, y - 5, a); p.box(m < 0 ? x - 3 : x + 2, y - 4, 2, 1, a); } },
    miniFace(p, x, y, a, b) { p.box(x - 1, y + 1, 3, 2, b); return p.ink; },
  },

  wisp: {
    color: "mint", eyes: "blocks", accent: "#f4d27a", floats: true, hat: [20, 8, 7, [12, 9]], face: [20, 17], book: [20, 25], shoulder: [28, 22], nudge: -8, edge: 31,
    thought: "stars", mark: ["..XX..", "..XX..", "XXXXXX", ".XXXX.", ".XXXX.", ".X..X."],   // a star
    draw(p, { a, b, bare, eyes, pose, time }) {
      const glow = pose.glow || 0, size = glow > 0 ? 2 : 1;
      const spots = pose.hold ? [[3, 9], [37, 12], [3, 18]] : pose.up ? [[2, 16], [37, 12], [6, 27]] : [[4, 9], [37, 12], [6, 27]];   // clear of his hands and his book
      if (glow >= 0) p.layer(() => spots.forEach(([x, y], i) => {   // sparkles
        if (i === 1 && pose.busy) return;   // its place is taken
        const n = (Math.floor(time * 2) + i) % 4 ? size : size - 1, at = y + sway(time + i, pose.busy);   // in step with his flame: each at its own pace makes his longest animations too big
        p.box(x, at - n, 1, 2 * n + 1, b); p.box(x - n, at, 2 * n + 1, 1, b);
      }));
      p.at(...pose.head, () => {
        const s = sway(time, pose.busy), up = pose.hold ? 1 : 0;
        const light = glow < 0 ? mix(a, WHITE, 0.25) : glow > 0 ? mix(b, WHITE, 0.6) : mix(a, WHITE, 0.65), r = glow > 0 ? 9 : 8;
        p.layer(() => {
          p.oval(20, 17, pose.stuffed ? 12.5 : 11, 11, a);
          if (bare) p.curve([[14, 9], [16, 5], [glow < 0 ? 19 : 20 + s, glow < 0 ? 4 : 0], [22, 5], [25 + s, 3], [27, 10]], a, true);   // his flame, which flickers, and sinks when he is down
          p.inside(() => p.oval(20, 18, pose.stuffed ? r + 1.5 : r, r, light, true));
        });
        drawEyes(p, 20, 16 - up, 3, eyes);
        p.both(() => p.box(13, 20 - up, 2, 1, mix(light, ROSY, 0.6)));   // cheeks
        drawMouth(p, 20, 21 - 2 * up, pose.mouth);
      });
      for (const [m, k] of raised(pose)) this.arm(p, a, [20 + m * 14, pose.up ? 8 : 16 - k * 4]);   // out of nowhere
    },
    arm(p, a, [x, y]) { p.layer(() => p.oval(Math.round(x), Math.round(y), 2, 2, a, true)); },
    hands(p, a) { for (const x of [8, 32]) this.arm(p, a, [x, 29]); },
    mini(p, x, y, a) { p.box(x, y - 6, 1, 1, a); p.box(x - 1, y - 5, 3, 2, a); },
    miniFace(p, x, y, a) { p.oval(x, y + 0.5, 2.4, 2.4, mix(a, WHITE, 0.65), true); return p.ink; },
  },

  penguin: {
    color: "sky", eyes: "blocks", accent: "#f7a93c", waist: 27, hat: [20, 5, 8, [11, 8]], face: [20, 13], book: [20, 24], shoulder: [31, 21], nudge: -6, edge: 31,
    thought: "fish", mark: [".XXXXX.", ".X...X.", ".X...X.", ".XX.XX.", ".XXXXX.", "XX...XX"],   // his shirt front
    draw(p, { a, b, bare, eyes, pose, time }) {
      const coat = coatOf(a), front = mix(a, WHITE, 0.92), wide = pose.stuffed ? 2 : 0, foot = shade(shade(b));
      cheer(p, pose, coat, [30, 19]);
      p.layer(() => { p.oval(20, 22, 13 + wide, 9, coat, false, 30); p.inside(() => p.oval(20, 24.5, 9.5 + wide, 8, front, true)); });
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { p.line([20, 5], [18, 1], 1, coat); p.line([21, 5], [23, 2], 1, coat); });   // a tuft
        p.layer(() => {
          p.oval(20, 12, 10, 9, coat);
          p.inside(() => { p.both(() => p.oval(16, 11.5, 3.4, 4.8, front, true)); p.oval(20, 16.5, 6.5, 4, front, true); });
        }, true);
        drawEyes(p, 20, 9, 3, eyes);
        // His beak says what a mouth does.
        if (pose.mouth === "open") { p.box(17, 16, 7, 2, p.ink); p.box(18, 18, 5, 1, foot); } else p.box(17, 16, 7, 1, foot);
        p.box(17, 14, 7, 1, b); p.box(16, 15, 9, 1, b);
        if (pose.mouth === "smile" || pose.mouth === "sad") p.both(() => p.put(15, pose.mouth === "sad" ? 16 : 14, foot));
      });
      const tap = !pose.busy && !pose.hold && !pose.up && Math.floor(time / 0.4) % 7 === 0 ? 1 : 0;   // one foot, when he has nothing to do
      p.layer(() => { p.round(6, 28, 11, 4, 2, b); p.round(24, 28 - tap, 11, 4, 2, b); });
      for (const x of [9, 13]) { p.box(x, 30, 1, 2, foot); p.box(x + 18, 30 - tap, 1, 2, foot); }
      if (!pose.up && !pose.hold) p.layer(() => {
        if (pose.far === undefined) { p.oval(8, 21, 2, 5.5, coat, true); p.box(8, 24.5, 2, 2, coat); }
        if (!pose.reach && pose.wave === undefined) { p.oval(32, 21, 2, 5.5, coat, true); p.box(31, 24.5, 2, 2, coat); }
      }, true);
    },
    arm: (p, a, to, drop) => limb(p, [31, 21 + drop], to, coatOf(a)),
    hands: (p, a) => paws(p, mix(a, DARK, 0.5)),   // lighter than his coat, or they would not show on a dark book
    mini(p, x, y, a, b) { p.box(x, y - 5, 1, 1, coatOf(a)); p.box(x - 3, y + 3, 2, 1, b); p.box(x + 2, y + 3, 2, 1, b); },
    miniFace(p, x, y, a, b) { p.oval(x, y, 3.6, 3.6, coatOf(a), true); p.oval(x, y + 1, 2.4, 2.6, mix(a, WHITE, 0.92), true); p.put(x, y + 1, b); return p.ink; },
  },

  meerkat: {
    color: "orange", eyes: "big", accent: "#f2a0b4", waist: 28, hat: [20, 4, 8, [11, 9]], face: [20, 12], book: [20, 25], shoulder: [25, 21], nudge: -11, edge: 31,
    thought: "bug", mark: [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."],   // a heart
    draw(p, { a, eyes, pose, time }) {
      const w = pose.stuffed ? 2 : 0, s = sway(time, pose.busy), sad = pose.mood === "sad";
      const fur = furOf(a), pale = mix(fur, "#fff3e2", 0.85), patch = mix(fur, BROWN, 0.4), tip = tipOf(a);
      p.layer(() => { p.line([14 - w, 29], [10 - w, 29], 2, fur); p.line([9 - w, 28], [8 - w + s, 22], 2, fur); p.box(7 - w + s, 19, 2, 3, tip); p.put(8 - w + s, 18, tip); });   // tail
      cheer(p, pose, fur, [26, 20], tip);
      p.layer(() => { for (const x of [14 - (w >> 1), 22 + (w >> 1)]) { p.round(x, 29, 5, 3, 1, fur, true); p.box(x + 2, 31, 1, 1, patch); } });   // feet
      const folded = pose.up || pose.hold ? [] : [-1, 1].filter(m => (m < 0 ? pose.far === undefined : !pose.reach && pose.wave === undefined));
      p.layer(() => {
        p.curve([[17, 14], [23, 14], [24 + w, 22], [25 + w, 28], [22, 30], [18, 30], [15 - w, 28], [16 - w, 22]], fur);
        p.inside(() => p.oval(20, 24, 3 + w, 6.4, pale, true));
        for (const m of folded) {   // his arms on his chest, and his dark little paws hanging from them
          const box = (x, y, wide, h, c) => p.box(m < 0 ? x : 41 - x - wide, y, wide, h, c);
          box(15, 18, 2, 2, fur); box(15, 20, 3, 1, fur); box(15, 21, 4, 1, fur); box(16, 22, 3, 1, fur);
          for (const [x, y] of [[17, 19], [18, 20], [15, 22], [16, 23]]) box(x, y, 1, 1, patch);
          box(18, 21, 2, 3, tip); box(18, 24, 2, 1, patch);
        }
      });
      p.at(...pose.head, () => {
        const y = 9, low = sad ? 1 : 0;
        p.layer(() => p.both(() => { p.round(10, y - 1 + low, 4, 4, 1, tip, true); p.box(11, y + low, 1, 2, mix(tip, "#2a2148", 0.35)); }));   // ears
        p.layer(() => {
          p.oval(20, y, 8.6, 7, fur); p.oval(20, y + 2.6, 8.4, 4.6, fur);
          p.inside(() => { p.oval(20, y + 6.4, 7.6, 4, pale, true); p.oval(20, y + 3.4, 3, 2.6, pale, true); });   // cheeks and snout
        }, true);
        p.both(() => { p.oval(15.4, y + 1, 2.7, 2.7, patch, true); p.box(12, y + 2, 2, 2, patch); });   // the patches round his eyes, drooping a little
        p.both(() => p.box(12, y + 4, 2, 1, ROSY));
        if (sad) for (const m of [-1, 1]) {   // puppy eyes
          const x = m < 0 ? 14 : 23;
          p.box(x, y + 1, 4, 3, p.ink); p.box(x + 1, y, 2, 5, p.ink); p.put(x + 1, y + 1, WHITE); p.box(x + 1, y + 3, 2, 1, "#8fa3c4");
          p.box(m < 0 ? 16 : 23, y - 3, 2, 1, p.ink); p.put(20 + m * 5, y - 2, p.ink);
        } else drawEyes(p, 20, y, 4, eyes);
        if (eyes.style === "big" && !eyes.mood && !eyes.blink) for (const x of [16, 25]) p.put(x + (pose.look?.[0] || 0), y + 2 + (pose.look?.[1] || 0), "#8d6f73");   // a second gleam, low down
        p.box(19, y + 3, 3, 1, p.ink); if (pose.mouth !== "open") p.put(20, y + 4, p.ink);   // his nose
        if (pose.mouth === "open") { p.box(19, y + 5, 3, 2, p.ink); p.box(19, y + 7, 3, 1, mix(ROSY, p.ink, 0.15)); }
        else if (sad) { p.box(19, y + 6, 3, 1, p.ink); p.put(18, y + 7, p.ink); p.put(22, y + 7, p.ink); }
        else drawMouth(p, 20, y + 5, pose.mouth);
      });
    },
    arm: (p, a, to, drop) => limb(p, [25, 21 + drop], to, furOf(a), tipOf(a)),
    hands: (p, a) => paws(p, tipOf(a)),
    mini(p, x, y, a) { p.box(x - 4, y - 2, 1, 2, tipOf(a)); p.box(x + 4, y - 2, 1, 2, tipOf(a)); },
    miniFace(p, x, y, a) {
      const fur = furOf(a); p.oval(x, y, 3.6, 3.6, fur, true); p.oval(x, y + 2, 2, 1.4, mix(fur, "#fff3e2", 0.85), true);
      for (const m of [-1, 1]) p.box(m < 0 ? x - 2 : x + 1, y - 1, 2, 2, mix(fur, BROWN, 0.4));
      return p.ink;
    },
  },

  sprout: {
    color: "coral", eyes: "blocks", accent: "#6fae6b", waist: 28, hat: [20, 13, 9, [14, 8]], face: [20, 22], book: [20, 25], lift: 3, shoulder: [31, 24], nudge: -6, edge: 34,
    thought: "sun", mark: [".XX.XX.", "XXX.XXX", ".XXXXX.", "...X...", ".XXXXX.", "..XXX.."],   // himself
    draw(p, { a, b, bare, eyes, pose, time }) {
      const wide = pose.stuffed ? 2 : 0, sad = pose.mood === "sad", x = 20 + sway(time, pose.busy), vein = shade(shade(b));
      cheer(p, pose, a, [31, 23]);
      p.at(...pose.head, () => {
        if (bare) {
          p.layer(() => p.line([20, 14], [x, 5], 2, shade(b)));
          for (const m of [-1, 1]) {   // two fat leaves, which hang when he is down
            const at = (dx, y) => [x + m * dx, y], tip = sad ? at(15, 13) : at(16, m < 0 ? 1 : -1);
            p.layer(() => {
              p.curve(sad ? [at(1, 7), at(7, 4), at(13, 7), tip, at(9, 13), at(4, 10)] : [at(1, 9), at(4, 2), at(11, -2), tip, at(14, 6), at(7, 10)], b);
              p.inside(() => p.line(at(2, 8), sad ? at(13, 11) : at(13, 2), 1, vein));
            });
          }
          if (pose.glow > 0) {   // a flower
            p.layer(() => { for (let i = 0; i < 5; i++) { const turn = (i * 0.4 - 0.5) * Math.PI; p.oval(x + Math.cos(turn) * 3.4, 3 + Math.sin(turn) * 3.4, 2, 2, "#f9b4cb", true); } });
            p.box(x - 1, 2, 3, 3, "#f7d14e");
          }
        } else p.layer(() => p.both(() => p.curve([[12, 13], [6, 13], [0, 8], [3, 5], [11, 9]], b)));   // they stick out from under a hat
        p.layer(() => { p.round(9 - wide, 15, 23 + 2 * wide, 17 - pose.head[1], 6, a); p.inside(() => p.box(10 - wide, 19, 1, 4, mix(a, WHITE, 0.35))); });
        p.layer(() => { p.round(7 - wide, 13, 27 + 2 * wide, 5, 2, a); p.inside(() => p.box(9 - wide, 13, 23 + 2 * wide, 1, "#6b4a3c")); });
        const up = pose.hold ? 1 : 0;   // so that he can see over his book
        drawEyes(p, 20, 20 - up, 5, eyes);
        for (const cheek of [12, 26]) p.box(cheek, 23 - up, 3, 2, mix(a, "#ffd9cf", 0.6));
        drawMouth(p, 20, 24 - 2 * up, pose.mouth);
      });
      arms(p, pose, a, [32 + wide, 24]);
    },
    arm: (p, a, to, drop) => limb(p, [31, 24 + drop], to, a),
    hands: (p, a) => paws(p, a, 27),
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 3, shade(b)); p.box(x - 3, y - 7, 3, 2, b); p.box(x + 1, y - 8, 3, 2, b); },
  },

  handheld: {
    color: "violet", eyes: "blocks", accent: "#e0567a", waist: 28, hat: [20, 3, 9, [13, 9]], face: [20, 10], book: [20, 26], shoulder: [32, 20], nudge: -5, edge: 33,
    thought: "invader", mark: ["..XXX..", "..X.X..", "XXX.XXX", "X.....X", "XXX.XXX", "..XXX.."],   // his buttons
    draw(p, { a, b, eyes, pose, time }) {
      const wide = pose.stuffed ? 2 : 0, left = 10 - wide / 2, deep = shade(shade(a)), dark = mix(a, DARK, 0.72), sad = pose.mood === "sad";
      const sleeps = pose.asleep, dim = sad || sleeps;
      const screen = sad ? "#8fa08a" : sleeps ? "#94ab86" : "#c3dba0", dot = "#35513f";   // it dims when he is down, and when he sleeps
      cheer(p, pose, a, [32, 19]);
      p.layer(() => { for (const x of [12, 23]) p.round(x, 29, 6, 3, 1, deep, true); });   // feet
      p.at(...pose.head, () => {
        p.layer(() => {
          p.round(8 - wide, 1, 25 + 2 * wide, 29, 3, a);
          p.inside(() => { p.box(9 - wide, 2, 23 + 2 * wide, 1, mix(a, WHITE, 0.5)); for (const x of [26, 28, 30]) p.line([x + wide, 28], [x + wide + 1, 25], 1, deep); });   // his speaker
        });
        p.round(left, 4, 21 + wide, 14, 2, dark, true);
        p.box(left + 3, 5, 15 + wide, 11, screen); p.box(left + 3, 5, 15 + wide, 1, shade(screen));
        p.put(left + 1, 9, dim ? shade(b) : "#ff6b6b");   // the light that says he is on
        drawEyes(p, 20, 8, 4, eyes, dot, true);
        drawMouth(p, 20, 12, pose.mouth, dot);
        const isPressed = pose.up || (!pose.busy && !pose.hold && Math.floor(time / 0.4) % 6 === 0);   // a button, now and then
        p.box(14, 20, 2, 6, dark); p.box(12, 22, 6, 2, dark);
        p.box(22, 23, 3, 3, isPressed ? shade(shade(b)) : b); p.box(26, 21, 3, 3, b);
      });
      arms(p, pose, a, [33 + wide, 21], 1.8, 2.6);
    },
    arm: (p, a, to, drop) => limb(p, [32, 20 + drop], to, a),
    hands: (p, a) => paws(p, a, 28),
    mini(p, x, y, a) { p.box(x - 3, y - 4, 7, 8, a); },
    miniFace(p, x, y, a, b) { p.box(x - 2, y - 2, 5, 4, "#c3dba0"); p.box(x - 2, y + 3, 2, 1, mix(a, DARK, 0.72)); p.put(x + 2, y + 3, b); return "#35513f"; },
  },
});
