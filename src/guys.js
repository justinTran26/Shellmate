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
 *   reach   [x, y]: his near hand, stretched out to there
 *   up      true: both hands in the air
 *   hold    true: his hands are on something in front of him (drawn by hands())
 *   glow    -1 dim, 0, 1 bright: the wisp's light, and what the sprout blooms by
 *   awake   true: his eyes are open, even in a style that rests closed
 *   busy    set by render.js: there is a prop beside him
 *   stuffed set by render.js: his context is nearly full, and so is he
 */
import { WHITE, mix, shade } from "./pen.js";
import { drawEyes, drawMouth } from "./wardrobe.js";

const limb = (p, from, to, c, w = 3) => p.layer(() => p.line(from, to, w, c));
/** Both arms in the air. Drawn before his body, so that they come from behind it. (x, y) is his right shoulder, (tx, ty) that hand. */
const cheer = (p, pose, c, [x, y], [tx, ty], w = 3) => { if (pose.up) for (const m of [1, -1]) limb(p, [20 + m * (x - 20), y], [20 + m * (tx - 20), ty], c, w); };
/** His arms at his sides, and the one that reaches for something. */
const arms = (p, pose, c, [x, y], rx = 1.5, ry = 2.2) => {
  if (!pose.up && !pose.hold) p.layer(() => { p.oval(40 - x, y, rx, ry, c, true); if (!pose.reach) p.oval(x, y, rx, ry, c, true); }, true);
  if (pose.reach) limb(p, [x, y], pose.reach, c);
};
/** His hands over the edge of a book. */
const paws = (p, c, y = 26) => { for (const x of [6, 31]) p.layer(() => p.round(x, y, 4, 4, 1, c, true)); };
/** -1, 0 or 1: a sway that takes a step a second, or every two while he works. A smooth one makes his longest animations too big for the app. */
const sway = (time, isBusy) => [0, 1, 0, -1][Math.floor(isBusy ? time / 2 : time) & 3];

const DARK = "#14122a";
/** The penguin's back and flippers: nearly black, with some of his colour in it. */
const coatOf = a => mix(a, DARK, 0.74);
const EARTH = "#9c6d4c";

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
    hands: (p, a) => paws(p, a),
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

  penguin: {
    color: "sky", eyes: "blocks", accent: "#f7a93c", waist: 27, hat: [20, 5, 8, [11, 8]], face: [20, 13], book: [20, 24], nudge: -3,
    thought: "fish", mark: [".XXXXX.", ".X...X.", ".X...X.", ".XX.XX.", ".XXXXX.", "XX...XX"],   // his shirt front
    draw(p, { a, b, bare, eyes, pose, time }) {
      const coat = coatOf(a), front = mix(a, WHITE, 0.92), wide = pose.stuffed ? 4 : 0, foot = shade(shade(b));
      cheer(p, pose, coat, [29, 20], [38, 9 + (Math.floor(time * 5) % 2) * 3], 4);   // he flaps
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
        p.oval(8, 21, 2, 5.5, coat, true); p.box(8, 24.5, 2, 2, coat);
        if (!pose.reach) { p.oval(32, 21, 2, 5.5, coat, true); p.box(31, 24.5, 2, 2, coat); }
      }, true);
      if (pose.reach) limb(p, [31, 20], pose.reach, coat, 4);
    },
    hands: (p, a) => paws(p, coatOf(a)),
    mini(p, x, y, a, b) { p.box(x - 1, y - 5, 3, 2, coatOf(a)); p.box(x - 4, y - 1, 1, 3, coatOf(a)); p.box(x - 3, y + 3, 2, 1, b); p.box(x + 2, y + 3, 2, 1, b); },
  },

  sprout: {
    color: "coral", eyes: "blocks", accent: "#6fae6b", waist: 28, hat: [20, 13, 9, [14, 8]], face: [20, 22], book: [20, 28], nudge: -4,
    thought: "sun", mark: [".XX.XX.", "XXX.XXX", ".XXXXX.", "...X...", ".XXXXX.", "..XXX.."],   // himself
    draw(p, { a, b, bare, eyes, pose, time }) {
      const wide = pose.stuffed ? 3 : 0, sad = pose.mood === "sad", x = 20 + sway(time, pose.busy), vein = shade(shade(b));
      cheer(p, pose, a, [30, 23], [38, 15]);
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
        p.layer(() => { p.round(9 - wide, 15, 23 + 2 * wide, 17 - pose.head[1], 6, a); p.inside(() => p.box(11 - wide, 19, 1, 6, mix(a, WHITE, 0.35))); });
        p.layer(() => { p.round(7 - wide, 13, 27 + 2 * wide, 5, 2, a); p.inside(() => p.box(9 - wide, 13, 23 + 2 * wide, 1, "#6b4a3c")); });
        const up = pose.hold ? 1 : 0;   // so that he can see over his book
        drawEyes(p, 20, 20 - up, 5, eyes);
        for (const cheek of [11, 27]) p.box(cheek, 23 - up, 3, 2, mix(a, "#ffd9cf", 0.6));
        drawMouth(p, 20, 24 - 2 * up, pose.mouth);
      });
      arms(p, pose, a, [32, 24]);
    },
    hands: (p, a) => paws(p, a, 30),
    mini(p, x, y, a, b) { p.box(x, y - 6, 1, 3, shade(b)); p.box(x - 3, y - 7, 3, 2, b); p.box(x + 1, y - 8, 3, 2, b); },
  },

  gopher: {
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

  handheld: {
    color: "violet", eyes: "blocks", accent: "#e0567a", waist: 28, hat: [20, 3, 9, [13, 9]], face: [20, 10], book: [20, 26], nudge: -3,
    thought: "invader", mark: ["..XXX..", "..X.X..", "XXX.XXX", "X.....X", "XXX.XXX", "..XXX.."],   // his buttons
    draw(p, { a, b, eyes, pose, time }) {
      const wide = pose.stuffed ? 4 : 0, left = 10 - wide / 2, deep = shade(shade(a)), dark = mix(a, DARK, 0.72), sad = pose.mood === "sad";
      const screen = sad ? "#8fa08a" : "#c3dba0", dot = "#35513f";   // it dims when he is down
      cheer(p, pose, a, [30, 20], [37, 11]);
      p.layer(() => { for (const x of [12, 23]) p.round(x, 29, 6, 3, 1, deep, true); });   // feet
      p.at(...pose.head, () => {
        p.layer(() => {
          p.round(8 - wide, 1, 25 + 2 * wide, 29, 3, a);
          p.inside(() => { p.box(9 - wide, 2, 23 + 2 * wide, 1, mix(a, WHITE, 0.5)); for (const x of [26, 28, 30]) p.line([x + wide, 28], [x + wide + 1, 25], 1, deep); });   // his speaker
        });
        p.round(left, 4, 21 + wide, 14, 2, dark, true);
        p.box(left + 3, 5, 15 + wide, 11, screen); p.box(left + 3, 5, 15 + wide, 1, shade(screen));
        p.put(left + 1, 9, sad ? shade(b) : "#ff6b6b");   // the light that says he is on
        drawEyes(p, 20, 8, 4, eyes, dot, true);
        drawMouth(p, 20, 12, pose.mouth, dot);
        const isPressed = pose.up || (!pose.busy && !pose.hold && Math.floor(time / 0.4) % 6 === 0);   // a button, now and then
        p.box(14, 20, 2, 6, dark); p.box(12, 22, 6, 2, dark);
        p.box(22, 23, 3, 3, isPressed ? shade(shade(b)) : b); p.box(26, 21, 3, 3, b);
      });
      arms(p, pose, a, [33, 21], 1.8, 2.6);
    },
    hands: (p, a) => paws(p, a, 28),
    mini(p, x, y, a, b) { p.box(x - 3, y - 5, 7, 2, a); p.box(x + 2, y + 3, 2, 1, b); },
  },
});
