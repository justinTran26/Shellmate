import assert from "node:assert/strict";
import { test } from "node:test";
import { LIVE_TIMING, REPLAY_TIMING, direct } from "../src/direct.js";
import { caption, describeEvent } from "../src/labels.js";
import { LIVE_BUDGET_WINDOWS, LIVE_DOZE_MS, LIVE_KEEP, LIVE_LAG_MAX, LIVE_TOOL_MIN, LIVE_WINDOW, LivePlayer } from "../src/liveplayer.js";
import { Pet } from "../src/pet.js";

/** A live player on a clock the test moves by hand. `at(ms)` sets the time; events are stamped with it. */
function liveAt(start = 1_000_000) {
  let now = start;
  const player = new LivePlayer({ now: () => now });
  return {
    player,
    at(ms) { now = start + ms; player.step(); return player; },
    push(ms, event) { now = start + ms; player.push({ ...event, at: now }); return player; },
    state: () => player.snapshot().state,
    variant: () => player.snapshot().act.variant,
  };
}

test("a new live player is an egg, and hatches on the first event", () => {
  const live = liveAt();
  assert.equal(live.state(), "egg");
  assert.equal(live.player.cur, 0);
  live.push(0, { type: "session_start" });
  assert.equal(live.state(), "idle");
  assert.equal(live.at(5000).cur, 5000, "time runs by the clock, not by events");
  assert.equal(live.player.playing, true);
  assert.equal(live.player.ended, false);
  assert.equal(live.player.progress, 1);
  live.player.toggle();
  live.player.seek(0);
  assert.equal(live.player.cur, 5000, "a running session cannot be paused or rewound");
});

test("events show as they arrive, and the log keeps the newest first", () => {
  const live = liveAt();
  live.push(0, { type: "session_start" });
  live.push(1000, { type: "prompt" });
  live.push(2000, { type: "tool_start", tool: "Read", target: "src/cart.js", id: 1 });
  const view = live.player.snapshot();
  assert.deepEqual({ state: view.state, tool: view.tool, target: view.target }, { state: "working", tool: "Read", target: "src/cart.js" });
  assert.deepEqual(live.player.recent(2).map(e => e.type), ["tool_start", "prompt"]);
  assert.deepEqual(live.player.recent(5, e => e.type !== "prompt").map(e => [e.type, e.t]), [["tool_start", 2000], ["session_start", 0]]);
});

test("a call that took a moment still gets a moment on screen", () => {
  const live = liveAt();
  live.push(0, { type: "prompt" });
  live.push(1000, { type: "tool_start", tool: "Read", target: "a.js", id: 1 });
  live.push(1010, { type: "tool_end", tool: "Read", target: "a.js", id: 1, ok: true });
  assert.equal(live.state(), "working", "it finished in 10 ms, but the pose is still up");
  assert.equal(live.at(1000 + LIVE_TOOL_MIN - 1).snapshot().state, "working");
  assert.equal(live.at(1000 + LIVE_TOOL_MIN).snapshot().state, "idle");
});

test("but the pet never falls far behind a burst of quick calls", () => {
  const live = liveAt();
  live.push(0, { type: "prompt" });
  for (let i = 0; i < 40; i++) {
    live.push(1000 + i * 20, { type: "tool_start", tool: "Read", target: `f${i}.js`, id: i });
    live.push(1010 + i * 20, { type: "tool_end", tool: "Read", target: `f${i}.js`, id: i, ok: true });
  }
  const last = live.player.events[live.player.events.length - 1];
  assert.ok(last.t - (1010 + 39 * 20) <= LIVE_LAG_MAX, "held back by at most the limit");
  for (let i = 1; i < live.player.events.length; i++) assert.ok(live.player.events[i].t >= live.player.events[i - 1].t, "still in order");
  assert.equal(live.at(1010 + 39 * 20 + LIVE_LAG_MAX).snapshot().state, "idle");
});

test("waiting for you is never held up, and takes what was queued with it", () => {
  const live = liveAt();
  live.push(0, { type: "prompt" });
  live.push(1000, { type: "tool_start", tool: "Read", target: "a.js", id: 1 });
  live.push(1010, { type: "tool_end", tool: "Read", target: "a.js", id: 1, ok: true });
  live.push(1020, { type: "tool_start", tool: "Bash", target: "git push", id: 2 });
  assert.equal(live.player.snapshot().tool, "Read", "the next call is waiting its turn");
  live.push(1030, { type: "waiting", tool: "Bash", target: "git push", id: 2 });
  const view = live.player.snapshot();
  assert.equal(view.state, "waiting");
  assert.deepEqual(view.asking, { tool: "Bash", target: "git push", ships: "", card: "" });
});

test("a helper's events do not hold anything up", () => {
  const live = liveAt();
  live.push(0, { type: "prompt" });
  live.push(1000, { type: "tool_start", tool: "Read", target: "a.js", id: 1 });
  live.push(1005, { type: "tool_start", tool: "Grep", target: "x", id: 9, agentId: "agent-1" });
  assert.equal(live.player.events[2].t, 1005);
});

test("a page that opens late is caught up at once, with reactions that are long over", () => {
  const live = liveAt(10_000_000);
  const began = 10_000_000 - 600_000;   // the session started ten minutes ago
  for (const [offset, event] of [[0, { type: "session_start" }], [1000, { type: "prompt" }], [2000, { type: "tool_start", tool: "Bash", target: "npm test", id: 1 }],
    [9000, { type: "tool_end", tool: "Bash", target: "npm test", id: 1, ok: true }], [10000, { type: "assistant_text", out: 30, final: true }], [10000, { type: "turn_end" }]]) {
    live.player.push({ ...event, at: began + offset });
  }
  assert.equal(live.player.cur, 600_000);
  assert.equal(live.player.idx, 6, "everything has been shown");
  assert.equal(live.state(), "asleep", "the party ended long ago");
  assert.equal(live.player.pet.passed, 1);
});

test("after a turn the pet rests for a while, then dozes off, then sleeps deeply much later", () => {
  const live = liveAt();
  live.push(0, { type: "prompt" });
  live.push(1000, { type: "turn_end" });
  assert.equal(live.state(), "idle", "still up");
  let view = live.player.snapshot();
  assert.equal(view.facts.resting, true);
  assert.equal(view.act.variant, "done");
  assert.deepEqual(caption(view), { label: "Your turn", detail: "Finished its turn", full: "" });
  assert.equal(live.at(1000 + LIVE_DOZE_MS - 1).snapshot().state, "idle");
  view = live.at(1000 + LIVE_DOZE_MS).snapshot();
  assert.deepEqual([view.state, view.act.variant], ["asleep", "nap"]);
  assert.equal(live.at(1000 + LIVE_DOZE_MS + LIVE_TIMING.deepSleep - 1).snapshot().act.variant, "nap");
  assert.equal(live.at(1000 + LIVE_DOZE_MS + LIVE_TIMING.deepSleep).snapshot().act.variant, "deep");
  live.push(2_000_000, { type: "prompt" });
  assert.equal(live.variant(), "pondering", "a new prompt wakes it");
  live.push(2_001_000, { type: "session_end" });
  assert.equal(live.at(2_010_000).snapshot().state, "asleep", "a session that is over goes straight to night");
  assert.equal(live.variant(), "night");
});

test("a turn you stopped does not claim to be finished", () => {
  const live = liveAt();
  live.push(0, { type: "prompt" });
  live.push(1000, { type: "turn_end", interrupted: true });
  const view = live.player.snapshot();
  assert.equal(view.act.variant, "stopped");
  assert.deepEqual(caption(view), { label: "Your turn", detail: "You stopped it", full: "" });
});

test("a replay still dozes off at once: resting is live only", () => {
  const pet = new Pet();
  pet.feed({ t: 0, type: "prompt" });
  pet.feed({ t: 1000, type: "turn_end" });
  assert.equal(pet.stateAt(1000), "asleep");
  assert.equal(pet.facts(1000).resting, false);
  const live = new Pet(1, { dozeAfter: 30000 });
  assert.equal(live.stateAt(0), "egg", "an egg does not rest");
  live.feed({ t: 0, type: "prompt" });
  live.feed({ t: 1000, type: "turn_end" });
  assert.equal(live.stateAt(30999), "idle");
  assert.equal(live.stateAt(31000), "asleep");
  assert.equal(live.sinceAt(32000), 1000, "asleep since it dozed off, not since the turn ended");
  live.reset();
  assert.equal(live.dozeAfter, 30000, "a reset keeps it");
});

test("live thresholds are real-time ones: seconds of waiting are nothing, a minute is a while", () => {
  for (const key of Object.keys(REPLAY_TIMING)) assert.ok(LIVE_TIMING[key] > REPLAY_TIMING[key], key);
  const live = liveAt();
  live.push(0, { type: "prompt" });
  live.push(1000, { type: "waiting", tool: "Bash", target: "git push", id: 1 });
  assert.equal(live.at(1000 + REPLAY_TIMING.impatient).snapshot().act.variant, "notice", "a replay would be impatient by now");
  assert.equal(live.at(1000 + LIVE_TIMING.wave).snapshot().act.variant, "wave");
  assert.equal(live.at(1000 + LIVE_TIMING.impatient).snapshot().act.variant, "impatient");

  const thinking = liveAt();
  thinking.push(0, { type: "prompt" });
  thinking.push(100, { type: "tool_start", tool: "Read", target: "a.js", id: 1 });
  thinking.push(2000, { type: "tool_end", tool: "Read", target: "a.js", id: 1, ok: true });
  for (const [after, variant] of [[LIVE_TIMING.puzzling - 1, "calm"], [LIVE_TIMING.puzzling, "puzzling"], [LIVE_TIMING.restless - 1, "puzzling"],
    [LIVE_TIMING.restless, "restless"], [LIVE_TIMING.patient - 1, "restless"], [LIVE_TIMING.patient, "patient"]]) {
    assert.equal(thinking.at(2000 + after).snapshot().act.variant, variant, String(after));
  }
  // The same view, judged by replay rules, would have been restless long before.
  assert.equal(direct({ state: "idle", facts: { since: 5000, turnTools: 1 } }).variant, "restless");
  assert.equal(direct({ state: "idle", facts: { since: 5000, turnTools: 1 } }, LIVE_TIMING).variant, "calm");
});

test("a wait that is over lets the pet get back to work before the call ends", () => {
  const live = liveAt();
  live.push(0, { type: "prompt" });
  live.push(1000, { type: "tool_start", tool: "Bash", target: "npm test", id: 1 });
  live.push(1100, { type: "waiting", tool: "Bash", target: "npm test", id: 1 });
  assert.equal(live.state(), "waiting");
  live.push(5000, { type: "waiting", id: 1, done: true });
  assert.equal(live.state(), "working");
  assert.equal(describeEvent({ type: "waiting", id: 1, done: true }), null, "not worth a line in the log");
  assert.equal(describeEvent({ type: "waiting", tool: "Bash", id: 1 }), "Asked for your OK to run a command");
});

test("energy drains towards a fixed budget, not the session's unknown total", () => {
  const live = liveAt();
  live.push(0, { type: "prompt" });
  assert.equal(live.player.snapshot().stats.energy, 1);
  live.push(1000, { type: "assistant_text", out: 0, tokens: LIVE_WINDOW * LIVE_BUDGET_WINDOWS / 2, contextUsed: 0.4 });
  let stats = live.player.snapshot().stats;
  assert.ok(stats.energy > 0.5 && stats.energy < 0.55, String(stats.energy));
  assert.equal(stats.fullness, 0.4);
  assert.equal(live.player.snapshot().counters.tokens, 500000);
  // A session with a bigger context window has a bigger budget.
  live.player.setWindow(1000000);
  stats = live.player.snapshot().stats;
  assert.ok(stats.energy > 0.9, String(stats.energy));
  live.player.setWindow(0);
  assert.equal(live.player.pet.budget, 5000000, "an unknown size changes nothing");
  live.player.reset();
  assert.equal(live.player.pet.budget, LIVE_WINDOW * LIVE_BUDGET_WINDOWS);
  assert.equal(live.state(), "egg");
});

test("a long session does not grow without end", () => {
  const live = liveAt();
  for (let i = 0; i < LIVE_KEEP * 3; i++) live.push(i * 3000, { type: "prompt" });
  assert.ok(live.player.events.length <= LIVE_KEEP * 2 + 1);
  assert.equal(live.player.recent(1)[0].t, (LIVE_KEEP * 3 - 1) * 3000);
  assert.equal(live.player.idx, live.player.events.length);
  live.player.push(null);
  live.player.push({ at: 5 });
  assert.equal(live.player.idx, live.player.events.length, "what is not an event is ignored");
});
