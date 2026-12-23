import assert from "node:assert/strict";
import { test } from "node:test";
import { Player, SPEEDS, TAIL_MS, speedFor } from "../src/player.js";
import { sampleSession } from "../src/sample.js";

const timeline = () => [
  { t: 0, type: "session_start" },
  { t: 1000, type: "tool_start", tool: "Bash", target: "npm test", tokens: 500, contextUsed: 0.3 },
  { t: 2000, type: "tool_end", tool: "Bash", target: "npm test", ok: true },
  { t: 3000, type: "session_end" },
];

test("a new player is an egg and steps harmlessly", () => {
  const player = new Player();
  player.step(1000);
  assert.equal(player.snapshot().state, "egg");
  assert.equal(player.playing, false);
  player.load([]);
  assert.equal(player.playing, false);
});

test("load starts playing from the beginning", () => {
  const player = new Player();
  player.load(timeline());
  assert.equal(player.playing, true);
  assert.equal(player.duration, 3000 + TAIL_MS);
  assert.equal(player.snapshot().state, "idle");
  assert.equal(player.snapshot().hatch, 0);
});

test("step advances by speed and feeds events as they pass", () => {
  const player = new Player();
  player.load(timeline());
  player.step(999);
  assert.equal(player.snapshot().state, "idle");
  player.step(1);
  const view = player.snapshot();
  assert.equal(view.state, "working");
  assert.equal(view.tool, "Bash");
  assert.equal(view.target, "npm test");
  assert.equal(view.stats.fullness, 0.3);
  player.speed = 10;
  player.step(100);
  assert.equal(player.cur, 2000);
  assert.equal(player.snapshot().state, "party");
  assert.equal(player.snapshot().counters.passed, 1);
});

test("playback stops at the end, and toggle replays from the start", () => {
  const player = new Player();
  player.load(timeline());
  player.step(1e9);
  assert.equal(player.ended, true);
  assert.equal(player.playing, false);
  assert.equal(player.progress, 1);
  player.toggle();
  assert.equal(player.cur, 0);
  assert.equal(player.playing, true);
  player.toggle();
  assert.equal(player.playing, false);
  player.step(500);
  assert.equal(player.cur, 0, "paused players do not move");
});

test("seeking backwards gives exactly the state that playing forwards did", () => {
  const forward = new Player();
  forward.load(sampleSession());
  const marks = [];
  for (let t = 0; t < forward.duration; t += 700) {
    forward.seek(t);
    marks.push([t, JSON.stringify(forward.snapshot())]);
  }
  const scrub = new Player();
  scrub.load(sampleSession());
  scrub.seek(scrub.duration);
  for (const [t, expected] of marks.reverse()) {
    scrub.seek(t);
    assert.equal(JSON.stringify(scrub.snapshot()), expected, "at " + t);
  }
});

test("seek clamps to the timeline", () => {
  const player = new Player();
  player.load(timeline());
  player.seek(-50);
  assert.equal(player.cur, 0);
  player.seek(1e9);
  assert.equal(player.cur, player.duration);
});

test("recent lists played events newest first", () => {
  const player = new Player();
  player.load(timeline());
  player.seek(2500);
  assert.deepEqual(player.recent(2).map(e => e.type), ["tool_end", "tool_start"]);
  assert.deepEqual(player.recent(5, e => e.type !== "tool_end").map(e => e.type), ["tool_start", "session_start"]);
});

test("long sessions open at a faster speed", () => {
  const minutes = n => n * 60000;
  assert.deepEqual([1, 6, 7, 20, 21, 600].map(n => speedFor(minutes(n))), [1, 1, 2, 2, 5, 5]);
  for (const n of [0, 3, 9, 20, 90]) assert.ok(SPEEDS.includes(speedFor(minutes(n))), "always a speed the menu offers");
});

test("the snapshot adds what only a replay knows: time to the next event, and how long the pause really was", () => {
  const player = new Player();
  player.load([
    { t: 0, type: "session_start", real: 0 }, { t: 1000, type: "prompt", real: 1000 },
    { t: 6000, type: "tool_start", tool: "Read", target: "a.js", real: 45000 }, { t: 7200, type: "tool_end", tool: "Read", target: "a.js", real: 3 },
    { t: 9000, type: "prompt", real: 99000 }, { t: 11000, type: "session_end" },
  ]);
  player.seek(2000);
  const thinking = player.snapshot();
  assert.deepEqual([thinking.state, thinking.facts.left, thinking.facts.pause, thinking.act.variant], ["idle", 4000, 45000, "patient"]);
  player.seek(8000);
  assert.equal(player.snapshot().facts.pause, undefined, "time spent waiting for the user is not thinking time");
  player.seek(11000);
  assert.equal(player.snapshot().facts.left, 5000, "after the last event, what is left is the tail");
});

test("the snapshot counts calls running at once, and says what a permission request is for", () => {
  const player = new Player();
  player.load([
    { t: 0, type: "session_start" },
    { t: 100, type: "tool_start", tool: "Read", target: "a.js", id: 1 }, { t: 100, type: "tool_start", tool: "Read", target: "b.js", id: 2 },
    { t: 1300, type: "tool_end", tool: "Read", target: "a.js", id: 1 }, { t: 1300, type: "tool_end", tool: "Read", target: "b.js", id: 2 },
    { t: 3000, type: "waiting", tool: "Bash", target: "npm publish", id: 3 }, { t: 9000, type: "session_end" },
  ]);
  player.seek(500);
  assert.deepEqual([player.snapshot().target, player.snapshot().others, player.snapshot().asking], ["b.js", 1, null]);
  player.seek(4000);
  assert.deepEqual([player.snapshot().state, player.snapshot().others, player.snapshot().asking], ["waiting", 0, { tool: "Bash", target: "npm publish", ships: "", card: "" }]);
});

test("the sample is calm: nothing on screen for under a second, and it ends rested", () => {
  const player = new Player();
  player.load(sampleSession());
  const beats = [];
  while (!player.ended) {
    const view = player.snapshot(), pose = [view.state, view.act.variant, view.tool, view.target].join(":");
    if (!beats.length || beats[beats.length - 1].pose !== pose) beats.push({ pose, ms: 0 });
    beats[beats.length - 1].ms += 50;
    player.step(50);
  }
  for (const beat of beats.slice(0, -1)) assert.ok(beat.ms >= 1000, beat.pose + " shows for " + beat.ms + " ms");
  assert.ok(beats.length >= 35 && beats.length <= 50, beats.length + " beats");
  assert.ok(player.duration > 90000 && player.duration < 150000, "about two minutes");
  assert.equal(player.snapshot().state, "asleep");
});
