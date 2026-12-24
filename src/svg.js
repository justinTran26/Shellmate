/**
 * The pet as one picture that moves by itself: an SVG that holds every frame
 * of an animation and plays them in a loop. It is for the plugin
 * (hooks/register.tsx), which can show a drawing but not run one frame by
 * frame. The frames come from render.js, so he looks as he does on the page.
 * Every picture is whole by itself: the app shows it as a plain image, and
 * swaps it for the next one without a gap. The next one begins with what was on
 * screen and lets that melt away (see playing), so nothing jumps either.
 * No DOM: it only makes text.
 */
import { xOf, yOf } from "./pen.js";
import { FACE, PORTRAIT, SCREEN, createRenderer, drawFace, drawPortrait, shiftOf } from "./render.js";
import { lengthOf } from "./stage.js";

/** The longest drawing Claude Code takes, in characters. */
export const SVG_MAX = 131072;
/** What is left of that for the picture before, which melts into this one: without the room for it he would switch with a jolt. */
export const MELT_ROOM = 12000;
/** How often the renderer changes the picture (FRAME_MS in render.js). */
const STEP_MS = 80;
/**
 * A loop is repeated until it is at least this long, so that a blink, which comes every few seconds, does not become
 * a twitch. The shorter lengths are for a picture with so much going on that it would not fit otherwise.
 */
const LOOP_MIN_MS = Object.freeze([4000, 2000, 1]);
/** Under the pointer he waves: his hand is up for this long, and then down. */
const WAVE_MS = 240;
/** How long one picture takes to melt into the next. Shorter than the plugin's look at what he is doing, so that it is over before there can be another. */
export const MELT_MS = 200;
/** For someone who asked for less motion: only what is there at the moment of rest is drawn. */
const CALM = "@media (prefers-reduced-motion:reduce){g g{opacity:0!important}g .r{opacity:1!important}}";
/** How long the egg takes to crack as far as it goes, */
export const EGG_MS = 3200;
/** and then to rock from side to side and back. */
const EGG_ROCK_MS = 2800;
/** How long the bits of shell fly when he hatches (HATCH_MS in render.js), rounded up. */
export const HATCH_SHOW_MS = 960;

/** How long until an animation comes to its end and only fidgets (ms): 0 once it has, Infinity for one that goes round. */
export const settlesIn = (view, played) => {
  const { ms, once } = view.state === "egg" ? { ms: EGG_MS, once: true } : lengthOf(view);
  return once ? Math.max(0, ms - played) : Infinity;
};
/** Whether it has. */
export const isSettled = (view, played) => settlesIn(view, played) === 0;

/** How far he is into the picture that shows this, when he is `played` ms into the animation: once that has settled there is a picture of its own for the rest. */
export function playedOf(view, played) {
  if (!isSettled(view, played)) return played;
  return played - (view.state === "egg" ? EGG_MS : lengthOf(view).ms);
}

/**
 * Which stretch of an animation to draw, and whether it goes round.
 * @returns {{ from: number, ms: number, loop: boolean }}
 */
function stretchOf(scene, least) {
  if (scene.hatching) return { from: 0, ms: HATCH_SHOW_MS, loop: false };
  const round = ms => Math.ceil(least / ms) * ms;
  if (scene.state === "egg" && scene.variant === "whole") return { from: 0, ms: scene.settled ? STEP_MS : round(EGG_ROCK_MS), loop: true };
  if (scene.state === "egg") return scene.settled ? { from: EGG_MS, ms: round(EGG_ROCK_MS), loop: true } : { from: 0, ms: EGG_MS, loop: false };
  const { ms, once } = lengthOf({ state: scene.state, tool: scene.tool, act: { variant: scene.variant } });
  if (once) return scene.settled || !ms ? { from: ms, ms: least, loop: true } : { from: 0, ms, loop: false };
  return { from: 0, ms: round(ms), loop: true };
}

/** A number for each of a pen's pictures, which is the same Map for the same picture: two frames made of the same ones are the same frame. */
const numbers = new WeakMap();
let given = 0;
function numberOf(pixels) {
  if (!numbers.has(pixels)) numbers.set(pixels, given++);
  return numbers.get(pixels);
}

/**
 * Something that draws on a canvas, as what it is made of: `name` is the same for two that come out the same, and
 * `pixels()` works it out, as a flat list of colours.
 */
function record({ W, H }, draw) {
  const parts = [], names = [];
  draw({
    fillStyle: "",
    fillRect(x, y, w, h) { parts.push([null, x, y, w, h, this.fillStyle]); names.push(`${x},${y},${w},${h},${this.fillStyle}`); },
    stamp(drawn, dx, dy, waist) { parts.push([drawn, dx, dy, waist]); names.push(`${numberOf(drawn)}@${dx},${dy},${waist}`); },
  });
  const pixels = () => {
    const all = new Array(W * H).fill("");
    for (const [drawn, x, y, w, h, colour] of parts) {
      if (!drawn) { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) all.fill(colour, j * W + Math.max(0, x), j * W + Math.min(W, x + w)); continue; }
      for (const [key, c] of drawn) {   // w is his waist here: the row that is left out when he breathes out, and what is above it is one lower
        const row = yOf(key), i = xOf(key) + x, j = row + y + (w && row < w ? 1 : 0);
        if (i >= 0 && i < W && j >= 0 && j < H && !(w && row === w)) all[j * W + i] = c;
      }
    }
    return all;
  };
  return { name: names.join(" "), pixels };
}
const raster = (size, draw) => record(size, draw).pixels();

/** One frame of an animation, `t` ms into it. `body`: the time his breathing and the like go by. `greet`: he looks up at you and waves instead, with his hand up (1) or down (0). */
function frameOf(scene, look, { t, body }, greet) {
  const { tool, variant, babies, mood, energy, stuffed, wear, glance } = scene;
  const info = { tool, act: { variant, since: t }, babies, mood, energy, stuffed, wear, glance, greet, hatch: scene.hatching ? t : Infinity };
  return record(SCREEN, ctx => createRenderer(ctx).draw(scene.state, info, body, look));
}
const paint = (...what) => frameOf(...what).pixels();

/**
 * Every frame of an animation. Most are like one before, so each is worked out only once.
 * @returns {{ kinds: string[][], which: number[] }} the ones that differ, in the order they come up, and which of them each frame is
 */
function framesOf(scene, look, moments) {
  const kinds = [], known = new Map();
  const which = moments.map(moment => {
    const { name, pixels } = frameOf(scene, look, moment);
    if (!known.has(name)) { known.set(name, kinds.length); kinds.push(pixels()); }
    return known.get(name);
  });
  return { kinds, which };
}

/** Pixels as lines one pixel thick, a path for each colour. `cells` are places in the picture, in order; `colourAt` says what each is. */
function paths(cells, colourAt, W = SCREEN.W) {
  const byColour = new Map();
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

/** The places whose colour is not the same in every frame. The rest of the picture stands still. */
function movingCells([first, ...rest]) {
  const moves = new Set();
  for (const kind of rest) for (let cell = 0; cell < first.length; cell++) if (kind[cell] !== first[cell]) moves.add(cell);
  return [...moves].sort((p, q) => p - q);
}

/** The frames that are one of `some` kinds, as "0110". */
const showing = (which, some) => { const isOn = new Set(some); return which.map(kind => (isOn.has(kind) ? "1" : "0")).join(""); };

/**
 * Two ways to cut up what moves (`cells`) into drawings that come and go, each a list of [the frames it shows in, its pixels].
 * Pixels that come and go together make one drawing: good when several slow rhythms cross, such as breathing and typing.
 */
function byRhythm({ kinds, which }, usual, cells) {
  const drawings = new Map();
  for (const cell of cells) {
    const colour = usual[cell], shows = new Map();
    for (let kind = 0; kind < kinds.length; kind++) {
      const other = kinds[kind][cell];
      if (other === colour) continue;
      const some = shows.get(other);
      if (some) some.push(kind); else shows.set(other, [kind]);
    }
    for (const [other, some] of shows) {
      const key = some.join();
      if (!drawings.has(key)) drawings.set(key, { some, pixels: new Map() });
      drawings.get(key).pixels.set(cell, other);
    }
  }
  return [...drawings.values()].map(({ some, pixels }) => [showing(which, some), pixels]);
}

/** Or one drawing for each different frame: good when one thing moves all the time. */
function byFrame({ kinds, which }, usual, cells) {
  const drawings = new Map();
  kinds.forEach((kind, number) => {
    const key = cells.map(cell => kind[cell]).join();
    if (!drawings.has(key)) drawings.set(key, { some: [], pixels: new Map(cells.filter(cell => kind[cell] !== usual[cell]).map(cell => [cell, kind[cell]])) });
    drawings.get(key).some.push(number);
  });
  return [...drawings.values()].map(({ some, pixels }) => [showing(which, some), pixels]);
}

/** The colour each pixel is most of the time: of two that are as common, the one that comes up first. */
function usualOf({ kinds, which }, cells) {
  const usual = [...kinds[0]], often = kinds.map(() => 0);
  for (const kind of which) often[kind]++;
  for (const cell of cells) {
    const counts = new Map();
    for (let kind = 0; kind < kinds.length; kind++) counts.set(kinds[kind][cell], (counts.get(kinds[kind][cell]) || 0) + often[kind]);
    let most = 0;
    for (const [colour, count] of counts) if (count > most) { most = count; usual[cell] = colour; }
  }
  return usual;
}

const drawCells = cells => paths([...cells.keys()], cell => cells.get(cell));

/**
 * The moments of an animation that are drawn, one every STEP_MS. What he does goes round in the time it takes. His breathing,
 * his tail and the like do not, and would be cut off wherever they are when it starts over, which looks like a twitch. So
 * in a loop those go on for half of it and then back again, and he ends as he began.
 * @returns {{ moments: { t: number, body: number }[], ms: number, loop: boolean, rest: number }}
 *   `rest`: the one moment that is shown to someone who asked for less motion: the middle of a loop, or the end of the rest
 */
export function momentsOf(scene, least = LOOP_MIN_MS[0]) {
  const { from, ms, loop } = stretchOf(scene, least), count = Math.max(1, Math.round(ms / STEP_MS)), isFolded = loop && scene.state !== "egg";
  const moments = Array.from({ length: count }, (_, i) => ({ t: from + i * STEP_MS, body: from + (isFolded ? Math.min(i, count - i) : i) * STEP_MS }));
  return { moments, ms, loop, rest: loop ? Math.floor(count / 2) : count - 1 };
}

/**
 * A picture of his whole screen: `sky` all over, and `drawings` on it. A line is drawn around its middle, so everything
 * moves down half a pixel to land on the grid. `shift`: how far out of his usual place he stands, for the next picture to know.
 */
const screen = (sky, drawings, scale, { styles = "", shift = 0 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="${SCREEN.W * scale}" height="${SCREEN.H * scale}" viewBox="0 0 ${SCREEN.W} ${SCREEN.H}" shape-rendering="crispEdges">` +
  `${styles && `<style>${styles}</style>`}<rect width="${SCREEN.W}" height="${SCREEN.H}" rx="3" fill="${sky}"/><g transform="translate(0 .5)"${shift ? ` data-x="${shift}"` : ""}>${drawings}</g></svg>`;

function compose(scene, look, scale, least) {
  const { moments, ms, loop, rest } = momentsOf(scene, least), frames = framesOf(scene, look, moments), sky = frames.kinds[0][0];
  const moves = movingCells(frames.kinds), usual = usualOf(frames, moves);
  const repeat = loop ? "repeatCount=\"indefinite\"" : "fill=\"freeze\"";
  const moving = [byRhythm, byFrame].map(cut => cut(frames, usual, moves).filter(([on, cells]) => on.includes("1") && cells.size).map(([on, cells]) =>
    `<g${on[rest] === "1" ? " class=\"r\"" : ""} opacity="${on[0]}">${drawCells(cells)}<animate attributeName="opacity" calcMode="discrete" dur="${ms}ms" ${repeat} ${timing(on)}/></g>`).join(""))
    .sort((p, q) => p.length - q.length)[0];
  return screen(sky, drawCells(new Map([...usual.entries()].filter(([, colour]) => colour !== sky))) + moving, scale, { styles: moving && CALM, shift: shiftOf(scene) });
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
    if (svg.length <= SVG_MAX - MELT_ROOM) break;
  }
  return svg;
}

/**
 * What takes the picture's place while the pointer is on it: he looks up from whatever he is doing, at one moment of it,
 * and waves; with less motion he only looks up. "" for an egg, and while he hatches.
 */
export function greetingSvg(scene, look, scale = 4) {
  if (scene.state === "egg" || scene.hatching) return "";
  const { moments, rest } = momentsOf(scene), [down, up] = [0, 1].map(greet => paint(scene, look, moments[rest], greet)), sky = down[0], cells = [...down.keys()];
  const still = new Map(cells.filter(cell => down[cell] !== sky).map(cell => [cell, down[cell]])), moved = new Map(cells.filter(cell => up[cell] !== down[cell]).map(cell => [cell, up[cell]]));
  return screen(sky, `${drawCells(still)}<g opacity="0">${drawCells(moved)}<animate attributeName="opacity" calcMode="discrete" dur="${WAVE_MS * 2}ms" repeatCount="indefinite" values="1;0"/></g>`, scale, { styles: CALM });
}

/** The same scene as animatedSvg draws, but he stands still, at its moment of rest: a fraction as long, for where there is no room for all of them to move. */
export function restingSvg(scene, look, scale = 4) {
  const { moments, rest } = momentsOf(scene), pixels = paint(scene, look, moments[rest]), sky = pixels[0];
  return screen(sky, drawCells(new Map([...pixels.entries()].filter(([, colour]) => colour !== sky))), scale);
}

/** What a picture shows when it has been playing for `ms`, standing still: the drawing alone, to put into another picture. */
export function frameAt(svg, ms) {
  const [, length, isLoop] = / dur="(\d+)ms" (repeatCount)?/.exec(svg) ?? [], at = length ? (isLoop ? (ms % length) / length : ms / length) : 0;
  return svg.slice(svg.indexOf("<rect"), svg.lastIndexOf("</svg>")).replace(/<g[^>]* opacity="[01]">(.*?)<animate [^>]*values="([^"]+)" keyTimes="([^"]+)"\/><\/g>/g, (_, drawing, values, times) =>
    values.split(";")[times.split(";").findLastIndex(time => Number(time) <= at)] === "1" ? drawing : "");
}

/** How far to the right he stands in a picture, or in what frameAt made of it. */
const placeIn = picture => Number(/ data-x="(\d+)"/.exec(picture)?.[1] ?? 0);
/** Move what is drawn in a picture: from `x` pixels out of its place, one at a time and `steps` in all, for as long as the melting takes. */
const sliding = (picture, x, steps) => picture.replace(/<g transform="translate\(0 \.5\)"[^>]*>/, group =>
  `${group}<animateTransform attributeName="transform" type="translate" additive="sum" calcMode="discrete" dur="${MELT_MS}ms" values="${Array.from({ length: Math.abs(steps) }, (_, i) => `${x + i * Math.sign(steps)} 0`).join(";")}"/>`);
/** With less motion there is none of this: the next picture is simply there. */
const AT_ONCE = "@media (prefers-reduced-motion:reduce){.m{display:none}svg>g{transform:translateY(.5px)!important}}";

/**
 * A picture that begins with what was on screen until now, and lets that melt away. What is the same in both does not
 * change for a moment. If he stands somewhere else in it, he goes there: the two move together, so there is never a second him.
 */
function melting(svg, before) {
  const way = placeIn(svg) - placeIn(before), [next, last] = way ? [sliding(svg, -way, way), sliding(before, 0, way)] : [svg, before];
  return next.replace(/<\/svg>$/, () => `<style>${AT_ONCE}</style><g class="m" opacity="0">${last}<animate attributeName="opacity" dur="${MELT_MS}ms" fill="freeze" values="1;0"/></g></svg>`);
}

/**
 * One showing of a picture. The browser keeps pictures it has shown, with the time they have got to: one that plays once
 * would be over already when it comes up again. So each showing is marked as its own (`take`).
 * @param {number} [from] how far into it he is: a picture that changes in the middle of an animation goes on from there
 * @param {string} [before] what was on screen until now (see frameAt)
 */
export function playing(svg, take, from = 0, before = "") {
  const marked = svg.replace("<svg ", `<svg id="t${take}" `), [, ms] = / dur="(\d+)ms" fill="freeze"/.exec(svg) ?? [];
  const late = Math.min(Math.round(from / STEP_MS) * STEP_MS, ms ? ms - STEP_MS : Infinity);   // one that is over before it begins would not be shown at all
  const joined = late > 0 ? marked.replaceAll(" dur=", ` begin="-${late}ms" dur=`) : marked;
  return [before && melting(joined, before), joined, marked].find(picture => picture && picture.length <= SVG_MAX) ?? svg;
}

/** A still picture for the designer's buttons: all of him, or only his face. */
export function stillSvg(look, { face = false, scale = 1 } = {}) {
  const size = face ? FACE : PORTRAIT, { W, H } = size, pixels = raster(size, ctx => (face ? drawFace : drawPortrait)(ctx, look)), back = pixels[0];
  const cells = [...pixels.keys()].filter(cell => pixels[cell] !== back);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">` +
    `<rect width="${W}" height="${H}" rx="3" fill="${back}"/><g transform="translate(0 .5)">${paths(cells, cell => pixels[cell], W)}</g></svg>`;
}

/** A patch of one colour, for choosing it. */
export const swatchSvg = (colour, size = 22) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 22 22"><rect width="22" height="22" rx="6" fill="${colour}"/></svg>`;
