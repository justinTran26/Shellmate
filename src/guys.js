/**
 * The four guys. Each one is drawn from the same kit (pen.js) in whatever
 * colour, eyes and hat he was given, and in whatever pose the scene asks for
 * (scenes.js). Keys match the ids in appearance.js.
 *
 * A pose, all of it optional:
 *   mood    "happy", "sad" or "shut": what his eyes do, whatever their style
 *   look    [x, y], -1..1: where he looks
 *   mouth   "smile" (the default), "flat", "open", "sad" or "none"
 *   head    [x, y]: his head moved by so many pixels
 *   reach   [x, y]: his near hand, stretched out to there
 *   up      true: both hands in the air
 *   hold    true: his hands are on something in front of him (drawn by hands())
 *   glow    -1 dim, 0, 1 bright: the wisp's light
 *   awake   true: his eyes are open, even in a style that rests closed
 *   busy    set by render.js: there is a prop beside him
 *   stuffed set by render.js: his context is nearly full, and so is he
 */
import { WHITE, mix, shade } from "./pen.js";
import { drawEyes, drawMouth } from "./wardrobe.js";

const limb = (p, from, to, c) => p.layer(() => p.line(from, to, 3, c));

/**
 * Every guy has:
 *   color, eyes   how he comes, until you change it
 *   accent        his second colour
 *   floats        he hovers; the others stand, and breathe by dropping row `waist`
 *   hat           where one sits: [x, y, half its width, [ear x, ear y]]
 *   face          the middle of it: [x, y]
 *   book          where he holds one
 *   nudge         how far props move towards him, so his arm reaches them
 *   thought       what he turns over in his mind while he thinks: one of THOUGHTS in props.js
 *   mark          what is on his mug, in rows of pixels: up to 7 wide and 6 high
 *   draw(p, { a, b, bare, eyes, pose, time })   a and b are his two colours; bare: nothing is on top of his head
 *   hands(p, a)   his hands, over a thing he is holding
 *   mini(p, x, y, a, b)       what sits on top of a helper's head
 *   miniFace(p, x, y)         optional: a helper's face; returns the colour of its eyes
 */
export const GUYS = Object.freeze({
  robot: {
    color: "silver", eyes: "blocks", accent: "#f0a35c", floats: true, hat: [20, 7, 8, [14, 8]], face: [20, 14], book: [20, 25], nudge: -1,
    thought: "gears", mark: ["...XX.", "..XX..", ".XXXX.", "...XX.", "..XX..", "..X..."],   // a bolt
    draw(p, { a, b, bare, eyes, pose }) {
      const screen = "#3a4260", light = "#9fe3d2";
      const hand = ([x, y]) => p.layer(() => p.oval(x, y, 2, 3, a, true));
      if (!pose.hold) {
        hand(pose.up ? [3.5, 9] : [5.5, 23]);
        if (!pose.reach) hand(pose.up ? [36.5, 9] : [34.5, 23]);
      }
      p.layer(() => { if (pose.stuffed) p.round(8, 20, 25, 10, 5, a); else p.round(13, 22, 15, 6, 3, a); p.round(16, 27, 9, 3, 1, b, true); });
      p.at(...pose.head, () => {
        if (bare) p.layer(() => { p.box(20, 4, 1, 4, a); p.oval(20, 3, 1.4, 1.4, b, true); });   // antenna
        p.layer(() => { p.round(7, 7, 27, 16, 5, a); p.inside(() => p.box(11, 8, 4, 1, WHITE)); });
        p.round(10, 10, 21, 10, 3, screen, true);
        drawEyes(p, 20, 13, 5, eyes, light, true);
        drawMouth(p, 20, 17, pose.mouth, light);
      });
      if (pose.reach) hand(pose.reach);
    },
    hands(p, a) { for (const x of [7, 33]) p.layer(() => p.oval(x, 29, 2, 2.6, a, true)); },
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 3, a); p.box(x - 1, y - 8, 3, 2, b); },
    miniFace(p, x, y) { p.box(x - 2, y - 2, 5, 4, "#3a4260"); return "#9fe3d2"; },
  },

  dino: {
    color: "sky", eyes: "blocks", accent: "#e48a62", waist: 27, hat: [20, 7, 7, [12, 7]], face: [20, 14], book: [20, 23], nudge: -6,
    thought: "blocks", mark: ["X..X..X", ".X.X.X.", ".XXXXX.", "..XXX..", "...X..."],   // a footprint
    draw(p, { a, b, bare, eyes, pose }) {
      p.layer(() => p.curve([[17, 26], [10, 26], [5, 22], [3, 16], [0, 20], [2, 27], [8, 31], [16, 31]], a));   // tail
      if (pose.up) { limb(p, [11, 23], [6, 17], a); limb(p, [29, 23], [34, 17], a); }
      p.at(...pose.head, () => p.layer(() => {   // spikes; a hat leaves only the two at the sides
        if (bare) {
          p.box(20, 1, 1, 2, b); p.box(19, 3, 3, 2, b); p.box(18, 5, 5, 2, b);
          p.both(() => { p.box(13, 3, 1, 2, b); p.box(12, 5, 3, 4, b); });
        } else p.both(() => { p.box(7, 6, 1, 2, b); p.box(7, 8, 3, 4, b); });
      }));
      p.layer(() => {
        if (pose.stuffed) p.oval(20, 23.5, 14, 8, a); else p.oval(20, 24, 8.5, 7, a);
        for (const x of [11, 23]) p.round(x, 29, 7, 3, 1, a, true);   // feet
        p.inside(() => p.oval(20, 28, pose.stuffed ? 10 : 5, 6, "#f6e6b8", true));
      });
      p.at(...pose.head, () => {
        p.layer(() => { p.oval(20, 14, 12, 8, a); p.inside(() => p.oval(20, 19, 8, 4, mix(a, WHITE, 0.35), true)); }, true);
        p.put(18, 16, p.edge); p.put(22, 16, p.edge);   // nostrils
        drawEyes(p, 20, 11, 6, eyes);
        drawMouth(p, 20, 18, pose.mouth);
      });
      if (!pose.up && !pose.hold) p.layer(() => { p.oval(12, 25, 1.4, 1.8, a, true); if (!pose.reach) p.oval(28, 25, 1.4, 1.8, a, true); }, true);
      if (pose.reach) limb(p, [28, 25], pose.reach, a);
    },
    hands(p, a) { for (const x of [6, 31]) p.layer(() => p.round(x, 26, 4, 4, 1, a, true)); },
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 2, b); p.box(x - 3, y - 5, 1, 2, b); p.box(x + 3, y - 5, 1, 2, b); },
  },

  cat: {
    color: "orange", eyes: "closed", accent: "#fff3e0", waist: 27, hat: [28, 9, 6, [9, 6]], face: [28, 15], book: [29, 25], nudge: -2,
    thought: "yarn", mark: [".XXX..X", "XXXXXXX", "XXXXXXX", ".XXX..X"],   // a fish
    draw(p, { a, b, bare, eyes, pose, time }) {
      const stripe = shade(shade(a)), sad = pose.mood === "sad", sway = Math.round(Math.sin(time * 1.7)), drop = sad ? 5 : 0;
      p.layer(() => p.curve([[9, 24], [4, 20], [2 + sway, 13 + drop], [3 + sway * 2, 7 + drop], [6 + sway * 2, 7 + drop], [6 + sway, 13 + drop], [8, 18], [13, 20]], a));   // tail
      p.layer(() => {
        const top = pose.stuffed ? 10 : 17, wide = pose.stuffed ? 3 : 0;
        p.round(4 - wide, top, 29 + 2 * wide, 32 - top, pose.stuffed ? 11 : 7, a);
        p.inside(() => { for (const x of [9, 13, 17]) p.box(x, top, 1, 5, stripe); p.round(18, 29, 15, 4, 1, b, true); });
      }, true);
      p.at(...pose.head, () => {
        p.layer(() => {
          // Ears: up, folded out when he is down, and spread to the sides under a hat.
          const [x, y] = bare ? (sad ? [18, 8] : [21, 5]) : sad ? [16, 9] : [17, 5];
          p.poly([[20, 15], [x, y], [x + 1, y], [28, 11]], a); p.poly([[36, 15], [56 - x, y], [55 - x, y], [28, 11]], a);
          p.oval(28, 16, 9, 7, a);
          p.inside(() => p.oval(28, 20, 5, 3, b, true));
        }, true);
        drawEyes(p, 28, 13, 4, eyes);
        p.put(28, 18, "#c4707c");   // nose
        if (pose.mouth === "open") p.box(27, 19, 3, 2, p.ink);
        else if (pose.mouth === "flat") p.box(27, 20, 3, 1, p.ink);
        else if (pose.mouth === "sad") { p.box(27, 19, 3, 1, p.ink); p.put(26, 20, p.ink); p.put(30, 20, p.ink); }
        else if (pose.mouth !== "none") { p.box(26, 19, 2, 1, p.ink); p.box(29, 19, 2, 1, p.ink); }
      });
      if (pose.up || pose.reach) {
        const [x, y] = pose.reach || [39, 21];
        limb(p, [32, 27], [y < 16 ? x + 4 : x, y], a);   // a raised paw stays clear of his face
      }
    },
    hands(p, a) { for (const x of [24, 31]) p.layer(() => p.round(x, 31, 4, 3, 1, a, true)); },
    mini(p, x, y, a) { p.box(x - 3, y - 6, 2, 3, a); p.box(x + 2, y - 6, 2, 3, a); },
  },

  wisp: {
    color: "mint", eyes: "blocks", accent: "#f4d27a", floats: true, hat: [20, 8, 7, [12, 9]], face: [20, 17], book: [20, 25], nudge: -3,
    thought: "stars", mark: ["..XX..", "..XX..", "XXXXXX", ".XXXX.", ".XXXX.", ".X..X."],   // a star
    draw(p, { a, b, bare, eyes, pose, time }) {
      const glow = pose.glow || 0, size = glow > 0 ? 2 : 1;
      if (glow >= 0) p.layer(() => [[4, 9], [37, 12], [6, 27]].forEach(([x, y], i) => {   // sparkles
        if (i === 1 && pose.busy) return;   // its place is taken
        const n = (Math.floor(time * 2) + i) % 4 ? size : size - 1, at = y + Math.round(Math.sin(time * 1.6 + i * 2));
        p.box(x, at - n, 1, 2 * n + 1, b); p.box(x - n, at, 2 * n + 1, 1, b);
      }));
      p.at(...pose.head, () => {
        const light = glow < 0 ? mix(a, WHITE, 0.25) : glow > 0 ? mix(b, WHITE, 0.6) : mix(a, WHITE, 0.65), r = glow > 0 ? 9 : 8;
        p.layer(() => {
          if (bare) p.curve([[18, 9], [18, 6], [22, 3], [22, 6], [24, 9]], a, true);
          p.oval(20, 17, pose.stuffed ? 14 : 11, 11, a);
          p.inside(() => p.oval(20, 18, pose.stuffed ? r + 3 : r, r, light, true));
        });
        drawEyes(p, 20, 16, 3, eyes);
        drawMouth(p, 20, 21, pose.mouth);
      });
      if (pose.reach) p.layer(() => p.oval(...pose.reach, 1.6, 1.6, a, true));
    },
    hands(p, a) { for (const x of [8, 32]) p.layer(() => p.oval(x, 29, 1.6, 1.6, a, true)); },
    mini(p, x, y, a) { p.box(x, y - 6, 2, 2, a); },
  },
});
