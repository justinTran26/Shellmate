import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE } from "../src/appearance.js";
import { TOOL_VARIANTS, VARIANTS } from "../src/direct.js";
import { Film } from "../src/film.js";
import { SCREEN, shiftOf } from "../src/render.js";
import { MELT_MS, SVG_MAX, animatedSvg, frameAt, playing } from "../src/svg.js";

const base = { tool: "", settled: false, hatching: false, babies: 0, mood: 1, energy: 1 };
const scenes = [
  { ...base, state: "idle", variant: "still", settled: true },
  ...Object.entries(VARIANTS).flatMap(([state, list]) => list.map(variant => ({ ...base, state, variant }))),
  ...Object.entries(TOOL_VARIANTS).flatMap(([tool, list]) => list.map(variant => ({ ...base, state: "working", tool, variant }))),
];
const pictures = new Map(scenes.map(scene => [scene, animatedSvg(scene, DEFAULT_APPEARANCE, 1)]));
const name = scene => [scene.state, scene.tool, scene.variant].filter(Boolean).join(" ");
const reading = pictures.get(scenes.find(s => s.variant === "code")), typing = pictures.get(scenes.find(s => s.variant === "test")), wincing = pictures.get(scenes.find(s => s.variant === "wince"));

/** The colours a still drawing comes to, `x` pixels out of its place. */
function colours(drawing, x = 0) {
  const { W, H } = SCREEN, pixels = new Array(W * H).fill(/<rect[^>]* fill="([^"]+)"/.exec(drawing)[1]);
  for (const [, colour, d] of drawing.matchAll(/<path stroke="([^"]+)" d="([^"]+)"/g))
    for (const [, left, y, n] of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) for (let i = +left + x; i < +left + x + +n; i++) if (i >= 0 && i < W) pixels[y * W + i] = colour;
  return pixels;
}
/** What melts away in a picture. */
const veil = source => /<g class="m" opacity="0">(.*)<animate [^>]*\/><\/g><\/svg>$/.exec(source)?.[1] ?? "";

test("whatever he does next, the first thing in the picture is what was on screen", () => {
  for (const [from, was] of pictures) for (const at of [0, 730, 5200]) {
    const before = frameAt(was, at);
    assert.doesNotMatch(before, /<animate|opacity/, name(from) + " stands still");
    for (const [to, next] of pictures) {
      const source = playing(next, 7, 0, before), melts = veil(source);
      assert.equal(melts.replace(/<animateTransform [^>]*\/>/, ""), before, `${name(from)} > ${name(to)}`);
      assert.match(source, new RegExp(`dur="${MELT_MS}ms" fill="freeze" values="1;0"/></g></svg>$`));
      assert.ok(source.length <= SVG_MAX);
    }
  }
});

test("a frame of a picture is what the picture shows at that moment, however often it has gone round", () => {
  const length = Number(/ dur="(\d+)ms"/.exec(reading)[1]);
  assert.notEqual(frameAt(reading, 0), frameAt(reading, 1000));
  assert.equal(frameAt(reading, 1000), frameAt(reading, 1000 + 3 * length));
  assert.equal(frameAt(wincing, 5000), frameAt(wincing, 600), "one that has ended holds its last");
  const still = animatedSvg({ ...base, state: "egg", variant: "whole", settled: true }, DEFAULT_APPEARANCE, 1);
  assert.equal(`${still.slice(0, still.indexOf("<rect"))}${frameAt(still, 300)}</svg>`, still, "and one that never moves is as it is");
});

test("when he stands somewhere else he goes there, and there is never a second him", () => {
  const still = scenes.find(s => s.variant === "still"), thinking = scenes.find(s => s.variant === "pondering"), steps = text => [...text.matchAll(/<animateTransform [^>]*values="([^"]+)"/g)].map(([, values]) => values.split(";").map(value => Number(value.split(" ")[0])));
  for (const [from, to] of [[still, thinking], [thinking, still]]) {
    const way = shiftOf(to) - shiftOf(from), before = frameAt(pictures.get(from), 0), [next, last] = steps(playing(pictures.get(to), 1, 0, before));
    assert.equal(Math.abs(way), 7);
    assert.deepEqual([next.length, last.length], [7, 7]);
    next.forEach((x, i) => assert.equal(shiftOf(to) + x, shiftOf(from) + last[i], "the two of them are in the same place"));
    assert.equal(last[0], 0, "which is at first where he was");
    assert.equal(Math.abs(next.at(-1)), 1, "and at last one step from where he is going");
    // His feet do not move, whatever he does: moved over, the one is on the other.
    const ground = pixels => pixels.slice(45 * SCREEN.W, 46 * SCREEN.W), at = x => ground(colours(before, x));
    assert.deepEqual(at(way), ground(colours(frameAt(pictures.get(to), 0))));
  }
  assert.doesNotMatch(playing(typing, 1, 0, frameAt(reading, 0)), /animateTransform/, "no step where there is none to take");
});

test("with less motion the next picture is simply there", () => {
  assert.match(playing(typing, 1, 0, frameAt(reading, 0)), /@media \(prefers-reduced-motion:reduce\)\{\.m\{display:none\}/);
});

test("one that would become too long goes without the melting, and is shown all the same", () => {
  const long = typing.replace("</svg>", " ".repeat(SVG_MAX - typing.length - 100) + "</svg>"), source = playing(long, 3, 0, frameAt(reading, 0));
  assert.ok(source.length <= SVG_MAX);
  assert.equal(source, playing(long, 3));
});

test("the film hands out the same text for as long as he does the same, and melts what was there into what comes", () => {
  const film = new Film(), show = (at, ...picture) => { film.roll(at); return film.show("mine", ...picture); }, first = show(1000, reading, 1);
  assert.equal(first, playing(reading, 1), "nothing was there before");
  assert.equal(show(1250, reading, 1), first);
  assert.equal(show(1500, reading, 1, 500), first, "he is that far into it already");
  const next = show(2400, typing, 2);
  assert.equal(next, playing(typing, 2, 0, frameAt(reading, 1400)));
  assert.equal(show(2650, typing, 2), next, "also once it has melted");
  assert.equal(show(3000, typing, 3), playing(typing, 3, 0, frameAt(typing, 600)), "the same thing once more is another showing of it");
});

test("a picture that came up in the middle is further on than it has been there for", () => {
  const film = new Film();
  film.roll(1000); film.show("mine", reading, 1, 800);
  film.roll(1200);
  assert.equal(film.show("mine", typing, 2), playing(typing, 2, 0, frameAt(reading, 1000)));
});

test("each place has a film of its own, and one that was off the screen starts afresh", () => {
  const film = new Film();
  film.roll(0); film.show("mine", reading, 1); film.show("other", typing, 1);
  film.roll(500);
  assert.equal(film.show("other", wincing, 2), playing(wincing, 2, 0, frameAt(typing, 500)));
  film.roll(1000);   // "mine" was not drawn the last time
  assert.equal(film.show("mine", typing, 2), playing(typing, 2));
});
