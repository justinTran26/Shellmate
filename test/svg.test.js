import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE, PARTS } from "../src/appearance.js";
import { TOOL_VARIANTS, VARIANTS } from "../src/direct.js";
import { GUYS } from "../src/guys.js";
import { FACE, PORTRAIT, SCREEN, createRenderer, drawFace, drawPortrait } from "../src/render.js";
import { lengthOf } from "../src/stage.js";
import { EGG_MS, SVG_MAX, animatedSvg, frameAt, greetingSvg, momentsOf, playedOf, playing, restingSvg, stillSvg } from "../src/svg.js";

const base = { tool: "", settled: false, hatching: false, babies: 0, mood: 1, energy: 1 };
const scenes = [
  ...Object.entries(VARIANTS).flatMap(([state, list]) => list.map(variant => ({ ...base, state, variant }))),
  ...Object.entries(TOOL_VARIANTS).flatMap(([tool, list]) => list.map(variant => ({ ...base, state: "working", tool, variant }))),
  { ...base, state: "working", tool: "Other", variant: "busy" },
];

test("a picture is plain shapes: no script, no link, nothing from elsewhere", () => {
  for (const scene of scenes) {
    const svg = animatedSvg(scene, DEFAULT_APPEARANCE);
    assert.doesNotMatch(svg.replace("http://www.w3.org/2000/svg", ""), /script|href|url\(|http|\son\w+=/i);
    assert.doesNotMatch(svg, /undefined|NaN/);
  }
});

/** What the SVG shows in frame `i` of `count`, read back from its markup: a list of colours. */
function readFrame(svg, i, count) {
  const { W, H } = SCREEN, pixels = new Array(W * H).fill(/<rect[^>]* fill="([^"]+)"/.exec(svg)[1]);
  const inner = svg.slice(svg.indexOf("<g transform"));
  const draw = shapes => {
    for (const [, colour, d] of shapes.matchAll(/<path stroke="([^"]+)" d="([^"]+)"/g))
      for (const [, x, y, n] of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) pixels.fill(colour, y * W + +x, y * W + +x + +n);
  };
  draw(inner.replace(/<g( class="r")? opacity.*?<\/g>/g, ""));
  for (const [, shapes, values, times] of inner.matchAll(/<g(?: class="r")? opacity[^>]*>(.*?)<animate[^>]* values="([^"]+)" keyTimes="([^"]+)"/g)) {
    const at = times.split(";").findLastIndex(time => Number(time) <= (i + 0.5) / count);
    if (values.split(";")[at] === "1") draw(shapes);
  }
  return pixels;
}

/** The same moment, straight from the renderer. */
function render(scene, look, t, body = t) {
  const { W, H } = SCREEN, pixels = new Array(W * H).fill("");
  const ctx = { fillStyle: "", fillRect(x, y, w, h) { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let k = Math.max(0, x); k < Math.min(W, x + w); k++) pixels[j * W + k] = this.fillStyle; } };
  createRenderer(ctx).draw(scene.state, { ...scene, act: { variant: scene.variant, since: t } }, body, look);
  return pixels;
}

test("frame by frame, the picture is what the renderer draws", () => {
  for (const scene of scenes.filter(s => s.state !== "egg" && !lengthOf({ ...s, act: s }).once)) {
    const svg = animatedSvg(scene, DEFAULT_APPEARANCE), ms = Number(/dur="(\d+)ms"/.exec(svg)[1]), count = Math.round(ms / 80);
    for (const i of [0, 7, Math.floor(count / 2), count - 1]) {
      const { t, body } = momentsOf(scene, ms).moments[i], got = readFrame(svg, i, count), want = render({ ...scene, hatch: Infinity }, DEFAULT_APPEARANCE, t, body);
      assert.equal(got.findIndex((colour, at) => colour !== want[at]), -1, `${scene.state} ${scene.variant} frame ${i}: first pixel that differs`);
    }
  }
});

test("his breathing and the like end where they began, so that he does not twitch when a loop starts over", () => {
  const STANDING = { ...base, state: "idle", variant: "still", settled: true };   // he does nothing else here
  for (const [guy, { color, eyes }] of Object.entries(GUYS)) {
    const look = { ...DEFAULT_APPEARANCE, guy, color, eyes }, { moments } = momentsOf(STANDING), frames = moments.map(({ t, body }) => render({ ...STANDING, hatch: Infinity }, look, t, body));
    const apart = (a, b) => a.reduce((n, colour, i) => n + (colour !== b[i]), 0), steps = frames.slice(1).map((frame, i) => apart(frame, frames[i]));
    assert.ok(apart(frames.at(-1), frames[0]) <= Math.max(...steps), guy);
  }
  for (const scene of scenes.filter(s => s.state !== "egg")) {
    const { moments, loop } = momentsOf(scene);
    assert.deepEqual(moments.map(m => m.t), moments.map((_, i) => moments[0].t + i * 80), "what he does goes forward");
    if (loop) assert.ok(moments.at(-1).body - moments[0].body <= 80);
  }
});

test("a loop goes round; an ending plays once and holds", () => {
  const loop = animatedSvg({ ...base, state: "waiting", variant: "wave" }, DEFAULT_APPEARANCE);
  assert.match(loop, /repeatCount="indefinite"/);
  const once = animatedSvg({ ...base, state: "talking", variant: "report" }, DEFAULT_APPEARANCE);
  assert.match(once, /fill="freeze"/);
  assert.doesNotMatch(once, /indefinite/);
});

test("the same scene is always the same picture", () => {
  assert.equal(animatedSvg(scenes[1], DEFAULT_APPEARANCE), animatedSvg({ ...scenes[1] }, { ...DEFAULT_APPEARANCE }));
});

test("the designer's pictures are what the renderer draws, for every choice there is", () => {
  for (const [key, , choices] of PARTS) for (const [id] of choices) {
    const look = { ...DEFAULT_APPEARANCE, [key]: id };
    for (const [face, { W, H }, draw] of [[false, PORTRAIT, drawPortrait], [true, FACE, drawFace]]) {
      const want = new Array(W * H).fill("");
      draw({ fillStyle: "", fillRect(x, y, w, h) { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let k = Math.max(0, x); k < Math.min(W, x + w); k++) want[j * W + k] = this.fillStyle; } }, look);
      const svg = stillSvg(look, { face }), got = new Array(W * H).fill(/<rect[^>]* fill="([^"]+)"/.exec(svg)[1]);
      for (const [, colour, d] of svg.matchAll(/<path stroke="([^"]+)" d="([^"]+)"/g))
        for (const [, x, y, n] of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) got.fill(colour, y * W + +x, y * W + +x + +n);
      assert.equal(got.findIndex((colour, at) => colour !== want[at]), -1, `${key} ${id}: first pixel that differs`);
    }
  }
});

test("each showing of a picture is one of its own, and can go on from the middle", () => {
  const svg = animatedSvg({ ...base, state: "sad", variant: "wince" }, DEFAULT_APPEARANCE), drawings = svg.split("<animate ").length - 1;
  assert.ok(drawings);
  assert.notEqual(playing(svg, 1), playing(svg, 2), "or the browser would show the end of the one it has already played");
  assert.equal(playing(svg, 1), playing(svg, 1, 30), "a moment too short to see");
  assert.equal(playing(svg, 1, 415).split(' begin="-400ms" dur="').length - 1, drawings);
  assert.equal(playing(svg, 3).replace(' id="t3"', ""), svg);
  assert.match(playing(svg, 1, 5000), /begin="-480ms"/, "and one that is over holds its last frame");
  for (const room of [2, 10, 100]) assert.ok(playing(svg + " ".repeat(SVG_MAX - svg.length - room), 1, 400).length <= SVG_MAX, "a mark never makes it too long to show");
});

test("how far he is into a picture is counted from where that picture starts", () => {
  const view = { state: "sad", tool: "", act: { variant: "wince" } }, { ms } = lengthOf(view);
  assert.deepEqual([playedOf(view, 200), playedOf(view, ms), playedOf(view, ms + 200)], [200, 0, 200]);
  assert.deepEqual([playedOf({ state: "egg", act: { variant: "" } }, 100), playedOf({ state: "egg", act: { variant: "" } }, EGG_MS + 100)], [100, 100]);
});

test("under the pointer he looks up and waves", () => {
  const scene = { ...base, state: "working", tool: "Read", variant: "code" }, svg = greetingSvg(scene, DEFAULT_APPEARANCE), hello = svg.slice(svg.indexOf("<g transform"));
  const frame = greet => {
    const { W, H } = SCREEN, pixels = new Array(W * H).fill(/<rect[^>]* fill="([^"]+)"/.exec(svg)[1]);
    for (const shapes of greet ? [hello] : [hello.replace(/<g opacity.*?<\/g>/, "")]) for (const [, colour, d] of shapes.matchAll(/<path stroke="([^"]+)" d="([^"]+)"/g))
      for (const [, x, y, n] of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) pixels.fill(colour, y * W + +x, y * W + +x + +n);
    return pixels;
  };
  assert.notDeepEqual(frame(1), frame(0), "his hand goes up and down");
  // Which moment of his work that is does not matter: it is one of them, with his hand down and with it up.
  const moments = Array.from({ length: 200 }, (_, i) => i * 40);
  for (const greet of [0, 1]) assert.ok(moments.some(t => String(render({ ...scene, hatch: Infinity, greet }, DEFAULT_APPEARANCE, t)) === String(frame(greet))), `greet ${greet}`);
});

test("the egg of a chat without a mate rocks but does not crack, and lies still when the work is done", () => {
  const egg = { ...base, state: "egg", variant: "whole" }, rocking = animatedSvg(egg, DEFAULT_APPEARANCE), still = animatedSvg({ ...egg, settled: true }, DEFAULT_APPEARANCE);
  assert.match(rocking, /<animate /);
  assert.doesNotMatch(still, /<animate /);
  const sum = since => { const rects = []; createRenderer({ set fillStyle(c) { this.c = c; }, fillRect(...r) { rects.push([this.c, ...r]); } }).draw("egg", { act: { variant: "whole", since } }, 0, DEFAULT_APPEARANCE); return rects; };
  assert.deepEqual(sum(9000), sum(0));
});

test("where there is no room to move he stands still, at the moment of rest, in a fraction of the length", () => {
  for (const scene of scenes) {
    const still = restingSvg(scene, DEFAULT_APPEARANCE), moving = animatedSvg(scene, DEFAULT_APPEARANCE), name = JSON.stringify(scene);
    assert.doesNotMatch(still, /<animate|<style/, name);
    assert.ok(still.length < 12000, `${name}: ${still.length}`);
    const { moments, rest, ms } = momentsOf(scene), colours = svg => [...svg.matchAll(/stroke="([^"]+)"/g)].map(([, colour]) => colour), shown = new Set(colours(frameAt(moving, ms * (rest + 0.5) / moments.length)));
    for (const colour of colours(still)) assert.ok(shown.has(colour), `${name}: ${colour} is in the one that stands still and not in the other`);
  }
});

test("what was drawn before makes no difference to a picture, though a good deal of it is used again", () => {
  const [one, other] = [{ ...DEFAULT_APPEARANCE, guy: "cat", hat: "cap" }, { ...DEFAULT_APPEARANCE, guy: "dino", hat: "cowboy" }], reading = { ...base, state: "working", tool: "Read", variant: "code" };
  const first = [animatedSvg(reading, one), greetingSvg(reading, one), stillSvg(one)];
  for (const scene of scenes) animatedSvg(scene, other);
  assert.deepEqual([animatedSvg(reading, one), greetingSvg(reading, one), stillSvg(one)], first);
});

test("an egg does not wave, nor does he while he comes out of it", () => {
  for (const scene of [{ ...base, state: "egg", variant: "" }, { ...base, state: "idle", variant: "calm", hatching: true }]) assert.equal(greetingSvg(scene, DEFAULT_APPEARANCE), "");
});

test("what he wears, how full he is and where he looks are in the picture", () => {
  const scene = { ...base, state: "idle", variant: "done", settled: true }, plain = animatedSvg(scene, DEFAULT_APPEARANCE);
  for (const extra of [{ stuffed: true }, { wear: "crown" }, { wear: "festive" }, { glance: true }]) assert.notEqual(animatedSvg({ ...scene, ...extra }, DEFAULT_APPEARANCE), plain, JSON.stringify(extra));
  assert.equal(animatedSvg({ ...scene, stuffed: false, wear: "", glance: false }, DEFAULT_APPEARANCE), plain);
});
