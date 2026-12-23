/**
 * What every guy can be given: a colour, eyes and a hat. Keys match the option
 * ids in appearance.js. The guys themselves are in guys.js.
 */
import { WHITE, mix, shade } from "./pen.js";

export const COLORS = Object.freeze({
  silver: "#b9c0cf", sky: "#7fb1cf", mint: "#8fcdb9", moss: "#94bd84", gold: "#ecc65f", orange: "#e89a55", coral: "#e08a7d", violet: "#b3a4e2",
});

/* ---- eyes ---- */

/** One open eye per style, its top left corner at (x, y). `dark` is the pupil where the eye has a white. */
const OPEN = {
  blocks(p, x, y, ink) { p.box(x, y, 2, 3, ink); },
  big(p, x, y, ink) { p.box(x - 1, y, 4, 3, ink); p.box(x, y - 1, 2, 5, ink); p.put(x, y, WHITE); },
  white(p, x, y, ink, [lx, ly], dark) { p.box(x - lx - 1, y - ly - 1, 4, 5, WHITE); p.box(x, y, 2, 3, dark); },
};

/** What a mood does to an eye, whatever its style. */
const MOODS = {
  happy(p, x, y, ink) { p.put(x - 1, y + 1, ink); p.box(x, y, 2, 1, ink); p.put(x + 2, y + 1, ink); },
  shut(p, x, y, ink) { p.put(x - 1, y + 1, ink); p.box(x, y + 2, 2, 1, ink); p.put(x + 2, y + 1, ink); },
  blink(p, x, y, ink) { p.box(x, y + 1, 2, 1, ink); },
  sad(p, x, y, ink) { p.box(x, y + 1, 2, 2, ink); },
};

/** Styles that are closed while he rests. They open when he has something to look at. */
const RESTING = { happy: "happy", closed: "shut" };

const FLUSH = "#e5605f";

export const EYES = Object.freeze(["blocks", "big", "white", "happy", "closed", "glasses"]);

/**
 * A pair of eyes, `gap` pixels either side of x.
 * @param {{ style: string, mood?: string, look?: number[], awake?: boolean, blink?: boolean, flushed?: boolean }} o
 *        mood overrides the style; look is where he looks; awake opens eyes that rest closed; flushed: he has a fever, and red cheeks
 * @param {string} [ink] the colour they are drawn in
 * @param {boolean} [screen] true for the robot, whose eyes are lights on a dark screen
 */
export function drawEyes(p, x, y, gap, o, ink = p.ink, screen = false) {
  const look = o.look || [0, 0], looking = look[0] !== 0 || look[1] !== 0;
  const mood = o.mood || (looking || o.awake ? "" : RESTING[o.style]) || (o.blink ? "blink" : "");
  for (const side of [-1, 1]) {
    const ex = side < 0 ? x - gap - 1 : x + gap;
    if (o.style === "glasses") {
      if (!screen) p.box(ex - 1, y - 1, 4, 5, "#f3f6fa");
      p.box(ex - 1, y - 2, 4, 1, ink); p.box(ex - 1, y + 4, 4, 1, ink);
      p.box(ex - 2, y - 1, 1, 5, ink); p.box(ex + 3, y - 1, 1, 5, ink);
      if (side < 0) p.box(ex + 4, y, 2 * gap - 5, 1, ink);   // the bridge
    }
    if (o.flushed) p.box(side < 0 ? ex - 2 : ex + 1, y + 4, 3, 2, FLUSH);
    if (mood) MOODS[mood](p, ex, y, ink);
    else (OPEN[o.style] || OPEN.blocks)(p, ex + look[0], y + look[1], ink, look, p.ink);
  }
}

/** A mouth whose top row is y: "smile", "flat", "open", "sad" or "none". */
export function drawMouth(p, x, y, kind = "smile", ink = p.ink) {
  if (kind === "none") return;
  if (kind === "flat") p.box(x - 1, y + 1, 3, 1, ink);
  else if (kind === "open") p.box(x - 1, y, 3, 2, ink);
  else if (kind === "sad") { p.box(x - 1, y, 3, 1, ink); p.put(x - 2, y + 1, ink); p.put(x + 2, y + 1, ink); }
  else { p.box(x - 1, y + 1, 3, 1, ink); p.put(x - 2, y, ink); p.put(x + 2, y, ink); }
}

/* ---- hats ---- */

const dome = (p, w, h, c) => p.round(-w, -h, 2 * w + 1, h + 1, Math.min(6, w - 1), c);

/**
 * Hats, drawn around (0, 0): the middle of the head, on the row the brim sits.
 * w is half the hat's width; [side, down] is where his ears are, for headphones.
 */
export const HATS = Object.freeze({
  none: null,
  cap(p, w) {
    const c = "#4f6fa8", h = w - 1;
    p.layer(() => { dome(p, w - 1, h, c); p.box(-1, -h - 1, 3, 1, c); });
    p.layer(() => p.round(-1, -1, w + 5, 3, 1, "#3c5686", true));
  },
  beanie(p, w) {
    const wool = "#fbeedb";
    p.layer(() => p.oval(0, -w - 2, 1.6, 1.6, wool));
    p.layer(() => dome(p, w - 1, w, "#c9605a"));
    p.layer(() => { p.round(-w, -2, 2 * w + 1, 4, 1, wool); for (let x = -w + 2; x < w; x += 3) p.box(x, -1, 1, 2, "#d9c7ae"); });
  },
  bucket(p, w) {
    const c = "#8a9a6b";
    p.layer(() => {
      p.round(-w + 2, -7, 2 * w - 3, 6, 2, c);
      p.poly([[-w + 1, -2], [w, -2], [w + 3, 2], [-w - 2, 2]], c);
      p.inside(() => p.box(-w - 3, -3, 2 * w + 7, 1, shade(shade(c))));
    });
  },
  hardhat(p, w) {
    const c = "#f1c04b", h = w - 1;
    p.layer(() => { dome(p, w - 1, h, c); p.box(-1, -h - 1, 3, h + 1, mix(c, WHITE, 0.4)); });
    p.layer(() => p.round(-w - 1, -1, 2 * w + 3, 2, 1, c));
  },
  tophat(p, w) {
    const c = "#3f4258";
    p.layer(() => { p.round(-w + 2, -10, 2 * w - 3, 11, 1, c); p.box(-w + 2, -4, 2 * w - 3, 2, "#c9605a"); });
    p.layer(() => p.round(-w - 1, -1, 2 * w + 3, 2, 1, c));
  },
  cowboy(p, w) {
    const c = "#a9774f";
    p.layer(() => {
      p.round(-w + 2, -8, 2 * w - 3, 9, 3, c);
      p.cut(() => p.box(-1, -8, 3, 1, c));
      p.inside(() => p.box(-w, -3, 2 * w + 1, 1, "#5f4331"));
    });
    p.layer(() => {
      p.box(-w - 2, -1, 2 * w + 5, 2, c);
      for (const m of [-1, 1]) { p.box(m * (w + 3) - (m < 0 ? 1 : 0), -2, 2, 2, c); p.box(m * (w + 4), -3, 1, 2, c); }   // the brim turns up
    });
  },
  headphones(p, w, [side, down]) {
    const c = "#474c66";
    p.layer(() => { p.oval(0, down, side, down + 3, c, true, down); p.cut(() => p.oval(0, down, side - 2, down + 1, c, true)); });
    for (const m of [-1, 1]) p.layer(() => p.round(m * side - 2, down - 3, 5, 8, 2, "#e0805f"));
  },
});

/** A pointed cap that hangs over to one side, with a bobble at the end; `marks` puts something on it. */
function droopy(p, w, c, trim, marks) {
  p.layer(() => {
    p.curve([[w - 1, -2], [w - 2, -6], [1, -10], [-w + 1, -10], [-w - 2, -6], [-w - 3, -1], [-w - 1, -1], [-w + 1, -3]], c);
    if (marks) p.inside(marks);
  });
  p.layer(() => p.oval(-w - 2, 1, 2, 2, trim));
  p.layer(() => p.round(-w, -3, 2 * w + 1, 3, 1, trim));
}

/**
 * What the day or the moment puts on his head, whatever hat you gave him (see wearing() in direct.js). Drawn as the hats
 * are. They are not for choosing, so they are not in the builder.
 */
export const COSTUMES = Object.freeze({
  crown(p, w) {
    const c = "#f2c94c", half = w - 1;
    p.layer(() => {
      p.poly([[-half, 1], [-half, -7], [-half / 2, -3], [0, -8], [half / 2, -3], [half, -7], [half + 1, 1]], c);
      p.box(-half, 0, 2 * half + 1, 1, shade(c));
      p.box(-1, -3, 3, 3, "#d9685f"); p.box(-half + 1, -2, 2, 2, "#6aa3d8"); p.box(half - 2, -2, 2, 2, "#6aa3d8");
    });
  },
  nightcap: (p, w) => droopy(p, w, "#6a78b8", "#f3f0e4", () => { for (const [x, y] of [[-w + 1, -7], [-1, -5], [3, -7], [-w - 1, -3]]) { p.box(x - 1, y, 3, 1, "#f2dc8a"); p.box(x, y - 1, 1, 3, "#f2dc8a"); } }),
  festive: (p, w) => droopy(p, w, "#cf4a45", WHITE),
});

/** What is on his head. A costume is for a head that has nothing on it: the hat you gave him is how you know him, so it stays. */
export const hatOn = (look, wear) => (look.hat === "none" && Object.hasOwn(COSTUMES, wear) ? wear : look.hat);

/** Draw a hat or a costume. */
export function drawHat(p, name, w, ears) {
  const hat = HATS[name] || COSTUMES[name];
  if (hat) hat(p, w, ears);
}

/** Hats that leave the top of the head free, so an antenna, spikes or a curl can still show. */
export const isBareheaded = hat => hat === "none" || hat === "headphones";
