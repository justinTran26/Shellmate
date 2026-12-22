/**
 * The pet as one picture that moves by itself: an SVG that holds every frame
 * of an animation and plays them in a loop. It is for the plugin's panel
 * (hooks/register.tsx), which can show a drawing but not run one frame by
 * frame. The frames come from render.js, so he looks as he does on the page.
 * No DOM: it only makes text.
 */
import { createRenderer, SCREEN } from "./render.js";
import { lengthOf } from "./stage.js";

/** The longest drawing Claude Code takes in a panel, in characters. */
export const SVG_MAX = 131072;
/** How often the renderer changes the picture (FRAME_MS in render.js). */
const STEP_MS = 80;
/**
 * A loop is repeated until it is at least this long, so that a blink, which comes every few seconds, does not become
 * a twitch. The shorter lengths are for a picture with so much going on that it would not fit otherwise.
 */
const LOOP_MIN_MS = Object.freeze([4000, 2000, 1]);
/** How long the egg takes to crack as far as it goes, and then to rock from side to side and back. */
const EGG_MS = 3200, EGG_ROCK_MS = 2800;
/** How long the bits of shell fly when he hatches (HATCH_MS in render.js), rounded up. */
export const HATCH_SHOW_MS = 960;

/** Whether an animation has come to its end, and only fidgets from here on. */
export const isSettled = (view, played) => {
  if (view.state === "egg") return played >= EGG_MS;
  const { ms, once } = lengthOf(view);
  return once && played >= ms;
};

/**
 * Which stretch of an animation to draw, and whether it goes round.
 * @returns {{ from: number, ms: number, loop: boolean }}
 */
function stretchOf(scene, least) {
  if (scene.hatching) return { from: 0, ms: HATCH_SHOW_MS, loop: false };
  const round = ms => Math.ceil(least / ms) * ms;
  if (scene.state === "egg") return scene.settled ? { from: EGG_MS, ms: round(EGG_ROCK_MS), loop: true } : { from: 0, ms: EGG_MS, loop: false };
  const { ms, once } = lengthOf({ state: scene.state, tool: scene.tool, act: { variant: scene.variant } });
  if (once) return scene.settled || !ms ? { from: ms, ms: least, loop: true } : { from: 0, ms, loop: false };
  return { from: 0, ms: round(ms), loop: true };
}

/** One frame as a flat list of colours. */
function paint(scene, look, t) {
  const { W, H } = SCREEN, pixels = new Array(W * H).fill("");
  const ctx = {
    fillStyle: "",
    fillRect(x, y, w, h) {
      for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) pixels[j * W + i] = this.fillStyle;
    },
  };
  const info = { tool: scene.tool, act: { variant: scene.variant, since: t }, babies: scene.babies, mood: scene.mood, energy: scene.energy, hatch: scene.hatching ? t : Infinity };
  createRenderer(ctx).draw(scene.state, info, t, look);
  return pixels;
}

/** Pixels as lines one pixel thick, a path for each colour. `cells` are places in the picture, in order; `colourAt` says what each is. */
function paths(cells, colourAt) {
  const { W } = SCREEN, byColour = new Map();
  for (let i = 0; i < cells.length;) {
    const cell = cells[i], colour = colourAt(cell);
    let n = 1;
    while (cells[i + n] === cell + n && (cell + n) % W && colourAt(cell + n) === colour) n++;
    byColour.set(colour, (byColour.get(colour) || "") + `M${cell % W} ${Math.floor(cell / W)}h${n}`);
    i += n;
  }
  return [...byColour].map(([colour, d]) => `<path stroke="${colour}" d="${d}"/>`).join("");
}

/** The frames a drawing shows in ("0110"), as the moments it comes and goes: SMIL's values and keyTimes. */
function timing(on) {
  const values = [], times = [];
  for (let i = 0; i < on.length; i++) {
    if (i && on[i] === on[i - 1]) continue;
    values.push(on[i]);
    times.push(i ? (i / on.length).toFixed(3).slice(1) : "0");
  }
  return `values="${values.join(";")}" keyTimes="${times.join(";")}"`;
}

/**
 * Two ways to cut up what moves into drawings that come and go, each a list of [the frames it shows in, its pixels].
 * Pixels that come and go together make one drawing: good when several slow rhythms cross, such as breathing and typing.
 */
function byRhythm(frames, usual) {
  const drawings = new Map();
  usual.forEach((colour, cell) => {
    const shows = new Map();
    frames.forEach((frame, i) => {
      if (frame[cell] === colour) return;
      if (!shows.has(frame[cell])) shows.set(frame[cell], new Array(frames.length).fill("0"));
      shows.get(frame[cell])[i] = "1";
    });
    for (const [other, on] of shows) {
      const key = on.join("");
      if (!drawings.has(key)) drawings.set(key, new Map());
      drawings.get(key).set(cell, other);
    }
  });
  return [...drawings];
}

/** Or one drawing for each different frame: good when one thing moves all the time. */
function byFrame(frames, usual) {
  const drawings = new Map();
  frames.forEach((frame, i) => {
    const key = frame.join();
    if (!drawings.has(key)) drawings.set(key, { on: new Array(frames.length).fill("0"), cells: new Map([...frame.entries()].filter(([cell, colour]) => colour !== usual[cell])) });
    drawings.get(key).on[i] = "1";
  });
  return [...drawings.values()].map(({ on, cells }) => [on.join(""), cells]);
}

/** The colour each pixel is most of the time. */
function usualOf(frames) {
  return frames[0].map((first, cell) => {
    const counts = new Map();
    for (const frame of frames) counts.set(frame[cell], (counts.get(frame[cell]) || 0) + 1);
    return counts.size === 1 ? first : [...counts].sort((p, q) => q[1] - p[1])[0][0];
  });
}

function compose(scene, look, scale, least) {
  const { W, H } = SCREEN, { from, ms, loop } = stretchOf(scene, least), count = Math.max(1, Math.round(ms / STEP_MS));
  const frames = Array.from({ length: count }, (_, i) => paint(scene, look, from + i * STEP_MS)), sky = frames[0][0];
  const usual = usualOf(frames), draw = cells => paths([...cells.keys()], cell => cells.get(cell));
  // For someone who asked for less motion: one picture, from the middle of a loop or the end of the rest.
  const rest = loop ? Math.floor(count / 2) : count - 1, repeat = loop ? "repeatCount=\"indefinite\"" : "fill=\"freeze\"";
  const moving = [byRhythm, byFrame].map(cut => cut(frames, usual).filter(([on, cells]) => on.includes("1") && cells.size).map(([on, cells]) =>
    `<g${on[rest] === "1" ? " class=\"r\"" : ""} opacity="${on[0]}">${draw(cells)}<animate attributeName="opacity" calcMode="discrete" dur="${ms}ms" ${repeat} ${timing(on)}/></g>`).join(""))
    .sort((p, q) => p.length - q.length)[0];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">` +
    (moving ? "<style>@media (prefers-reduced-motion:reduce){g g{opacity:0!important}g .r{opacity:1!important}}</style>" : "") +
    // A line is drawn around its middle, so everything moves down half a pixel to land on the grid.
    `<rect width="${W}" height="${H}" rx="3" fill="${sky}"/><g transform="translate(0 .5)">` +
    `${draw(new Map([...usual.entries()].filter(([, colour]) => colour !== sky)))}${moving}</g></svg>`;
}

/**
 * Draw a scene (see PanelPet.scene in panel.js) as a self-playing SVG.
 * @param {object} scene which animation, and what shape he is in
 * @param {object} look a normalized appearance (see appearance.js)
 * @param {number} [scale] screen pixels to one of his
 */
export function animatedSvg(scene, look, scale = 4) {
  let svg = "";
  for (const least of LOOP_MIN_MS) {
    svg = compose(scene, look, scale, least);
    if (svg.length <= SVG_MAX) break;
  }
  return svg;
}
