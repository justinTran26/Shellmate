import assert from "node:assert/strict";
import { test } from "node:test";
import { TOOL_VARIANTS, VARIANTS } from "../src/direct.js";
import { DEFAULT_APPEARANCE } from "../src/appearance.js";
import { STATES } from "../src/pet.js";
import { Player } from "../src/player.js";
import { createRenderer } from "../src/render.js";
import { sampleSession } from "../src/sample.js";
import { HURRY_MS, LENGTHS, Stage, lengthOf, previewTime } from "../src/stage.js";

const FRAME = 16;
const view = (state, variant, { tool = "", since = 0, target = "", tokens = 0 } = {}) => ({ state, tool, target, hatch: Infinity, stats: {}, counters: { tokens }, act: { variant, since } });
const read = extra => view("working", "code", { tool: "Read", ...extra });
const grep = extra => view("working", "magnifier", { tool: "Grep", ...extra });

/** Show `asked` every frame from `from` for `ms`, and return the last picture. */
function run(stage, asked, from, ms) {
  let out;
  for (let t = from; t <= from + ms; t += FRAME) out = stage.show(asked, t);
  return out;
}

test("every animation there is has a length", () => {
  for (const [state, variants] of Object.entries(VARIANTS)) for (const v of variants) assert.ok(LENGTHS[state][v], state + ":" + v);
  for (const [family, variants] of Object.entries(TOOL_VARIANTS)) for (const v of variants) assert.ok(LENGTHS[family][v], family + ":" + v);
  assert.equal(lengthOf(view("working", "busy", { tool: "SomethingNew" })), LENGTHS.Other.busy);
  assert.equal(lengthOf(view("idle", "no such version")).ms, 0);
});

test("the lengths are those of the scenes: once round, the picture is back where it began", () => {
  /** The pixels of one moment of one animation. The clock stands still, so that only the scene itself can differ. */
  const picture = (state, tool, variant, since) => {
    const seen = new Map(), ctx = { fillStyle: "", fillRect(x, y, w, h) { for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) seen.set((x + i) + "," + (y + j), this.fillStyle); } };
    createRenderer(ctx).draw(state, { tool, act: { variant, since }, babies: 0, hatch: Infinity, mood: 1, energy: 1 }, 8000, DEFAULT_APPEARANCE);
    return seen;
  };
  const apart = (a, b) => { let n = 0; for (const key of new Set([...a.keys(), ...b.keys()])) if (a.get(key) !== b.get(key)) n++; return n; };
  const tools = { Todo: "TodoWrite", Other: "SomethingNew" };
  for (const [group, variants] of Object.entries(LENGTHS)) for (const [variant, { ms, once }] of Object.entries(variants)) {
    assert.equal(ms % 80, 0, `${group}:${variant} is a whole number of pictures`);
    if (once) continue;
    const at = since => picture(STATES.includes(group) ? group : "working", tools[group] || group, variant, since), first = at(0);
    assert.equal(apart(first, at(ms)), 0, `${group}:${variant} is not back at its start after ${ms} ms`);
    assert.ok([0.2, 0.35, 0.5, 0.65, 0.8].some(part => apart(first, at(ms * part))), `${group}:${variant} moves`);
  }
});

test("an animation that is interrupted is played to its end, then the next starts at its beginning", () => {
  const stage = new Stage(), length = LENGTHS.Read.code.ms;
  run(stage, read({ target: "a.js" }), 0, 1200);
  let last = 0, t = 1216, out;
  for (; ; t += FRAME) {
    out = stage.show(grep({ tokens: 7 }), t);
    if (out.tool !== "Read") break;
    assert.equal(out.target, "a.js", "the caption goes with what is on screen");
    assert.equal(out.counters.tokens, 7, "the counters do not wait");
    assert.ok(out.act.since >= last, "only ever forwards");
    last = out.act.since;
  }
  assert.ok(last > length - 100 && last <= length, "it got to the end: " + last);
  assert.ok(t - 1216 <= HURRY_MS + FRAME, "without falling far behind");
  assert.equal(out.tool, "Grep");
  assert.equal(out.act.since, 0);
});

test("something that came and went meanwhile is shown before going back to thinking, but not after it stopped mattering", () => {
  const until = (stage, asked, t) => { let out; const from = stage.show(asked, t).act; do out = stage.show(asked, t += FRAME); while (out.act.since >= from.since && out.state === "working"); return [out, t]; };
  const thinking = view("idle", "calm");
  for (const [between, then] of [[view("talking", "report"), "talking"], [view("waiting", "notice"), "idle"]]) {
    const stage = new Stage();
    run(stage, read(), 0, 1200);
    stage.show(between, 1216);
    const [out, t] = until(stage, thinking, 1232);
    assert.equal(out.state, then);
    assert.equal(run(stage, thinking, t, 2 * HURRY_MS).state, "idle", "and then it thinks");
  }
});

test("a step too quick to be seen while it lasts is shown before he goes on thinking, whenever it comes", () => {
  const thinking = view("idle", "pondering"), { ms } = LENGTHS.idle.pondering;
  for (const hurries of [true, false]) for (let at = 0; at < 2 * ms; at += 80) {
    const stage = new Stage({ hurries });
    run(stage, thinking, 0, at);
    stage.show(read(), at + 16);
    let seen = 0;
    for (let t = at + 32; t < at + 9000; t += FRAME) if (stage.show(thinking, t).tool === "Read") seen += FRAME;
    assert.ok(seen >= HURRY_MS - FRAME, `after ${at} ms of thinking it is there for ${seen} ms`);
    assert.ok(stage.show(thinking, at + 9000).state === "idle" && stage.left === Infinity, "once, and then he thinks on");
  }
});

test("what is caught up on is seen, and not gone in a blink", () => {
  const thinking = view("idle", "calm");
  for (const hurries of [true, false]) for (const [group, versions] of Object.entries(LENGTHS)) for (const [variant, { ms, once }] of Object.entries(versions)) {
    if (["egg", "idle", "asleep", "waiting", "swarming"].includes(group)) continue;   // these are not caught up on
    const isWork = !STATES.includes(group), other = group === "Edit" ? read() : view("working", "diff", { tool: "Edit" });
    const missed = view(isWork ? "working" : group, variant, { tool: isWork ? { Todo: "TodoWrite", Other: "SomethingNew", Mcp: "mcp__a__b" }[group] ?? group : "" });
    const stage = new Stage({ hurries });
    run(stage, other, 0, 1000);
    run(stage, missed, 1016, 300);
    let seen = 0;
    for (let t = 1332; t < 9000; t += FRAME) if (stage.show(thinking, t).act.variant === variant) seen += FRAME;
    assert.ok(seen >= Math.min(ms, HURRY_MS) - FRAME, `${group}:${variant}${once ? "" : ", which goes round,"} is there for ${seen} ms`);
  }
});

test("where nothing can be played faster, he finishes what is nearly over and leaves the rest, always at his own speed", () => {
  const { ms } = LENGTHS.Read.code;
  for (const [played, leaves] of [[200, HURRY_MS], [1000, HURRY_MS], [2000, 2000], [ms - 800, ms], [ms - HURRY_MS, ms]]) {
    const stage = new Stage({ hurries: false });
    let out = stage.show(read({ since: played }), 0), last = played;
    assert.equal(stage.left, Infinity, "nothing is waiting");
    for (let t = 0; out.tool === "Read"; t += FRAME) {
      out = stage.show(grep(), t);
      if (out.tool !== "Read") break;
      assert.equal(out.act.since, played + t, "at his own speed");
      assert.equal(stage.left, leaves - out.act.since, "and it is known when");
      last = out.act.since;
    }
    assert.ok(last <= leaves && last > leaves - FRAME - 1, `from ${played} he goes on to ${last}, for ${leaves}`);
    assert.equal(out.act.since, 0);
  }
});

test("what little is left is played at its own speed", () => {
  const stage = new Stage(), nearly = LENGTHS.Read.code.ms - 800;
  stage.show(read({ since: nearly }), 0);
  assert.equal(stage.show(grep(), 400).act.since, nearly + 400);
  assert.equal(stage.show(grep(), 900).tool, "Grep");
});

test("the same animation asked for again carries on instead of jumping back", () => {
  const stage = new Stage();
  run(stage, read({ target: "a.js" }), 0, 1200);
  const out = stage.show(read({ target: "b.js" }), 1216);
  assert.equal(out.act.since, 1216 - (1216 % FRAME));
  assert.equal(out.target, "b.js");
  // Back to what it was doing before it had finished: it was never away.
  stage.show(grep(), 1232);
  assert.equal(stage.show(read(), 1248).tool, "Read");
});

test("one with an ending plays again when asked again, but not before it has ended", () => {
  const stage = new Stage(), aside = since => view("talking", "aside", { since }), { ms } = LENGTHS.talking.aside;
  stage.show(aside(0), 0);
  stage.show(aside(1000), 1000);
  assert.equal(stage.show(aside(0), 1100).act.since, 1100);
  assert.equal(stage.show(aside(ms - 1100), ms).act.since, 0);
  assert.equal(stage.show(aside(ms), ms + 500).act.since, 500, "once is enough");
});

test("the pet keeps moving when the session does not: paused, or over", () => {
  const stage = new Stage(), asleep = view("asleep", "night", { since: 5000 });
  const first = stage.show(asleep, 0).act.since;
  assert.equal(stage.show(asleep, 3000).act.since, first + 3000);
});

test("after a jump in time there is nothing to finish", () => {
  const stage = new Stage();
  run(stage, read(), 0, 500);
  stage.reset();
  const out = stage.show(grep({ since: 300 }), 516);
  assert.equal(out.tool, "Grep");
  assert.equal(out.act.since, 300);
});

test("a preview starts over only between rounds", () => {
  for (const v of [read(), view("working", "diff", { tool: "Edit" }), view("party", "cheer")]) {
    const { ms } = lengthOf(v);
    for (let t = 0; t < 60000; t += 100) {
      const a = previewTime(v, t, 12000), b = previewTime(v, t + 100, 12000);
      if (b < a) assert.ok(ms - (a % ms) <= 100 || a % ms === 0, "cut at " + a);
    }
  }
  assert.equal(previewTime(view("egg", "egg"), 12500, 12000), 500);
});

test("through a whole session, at any speed, nothing is ever cut short", () => {
  for (const speed of [1, 5, 50]) {
    const player = new Player(), stage = new Stage(), seen = new Set();
    player.load(sampleSession());
    player.speed = speed;
    let before = null;
    for (let now = 0; !player.ended; now += FRAME) {
      player.step(FRAME);
      const out = stage.show(player.snapshot(), now), scene = out.state + ":" + (out.state === "working" ? out.tool : "") + ":" + out.act.variant;
      seen.add(out.state);
      if (before && before.scene !== scene) {
        const { ms, once } = before.length, left = once ? Math.max(0, ms - before.since) : ms ? (ms - (before.since % ms)) % ms : 0;
        // One frame of the fastest finish there is.
        assert.ok(left <= FRAME * Math.max(1, ms / HURRY_MS) + 1e-6, `${speed}x: ${before.scene} was cut ${Math.round(left)} ms short`);
      }
      before = { scene, since: out.act.since, length: lengthOf(out) };
    }
    if (speed === 1) for (const state of Object.keys(VARIANTS)) assert.ok(seen.has(state), "never saw " + state);
  }
});
