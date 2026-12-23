import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEEP_SLEEP_AFTER_MS, LONG_REPLY_TOKENS, LONG_THINK_MS, IMPATIENT_AFTER_MS, PATIENT_AFTER_MS, PUZZLE_MS, PUZZLING_AFTER_MS, RAINCLOUD_STREAK,
  RESTLESS_AFTER_MS, SETTLE_IN_MS, SPINNING_AFTER_MS,
  SWITCH_MIN_MS, TOOL_VARIANTS, VARIANTS, WAVE_AFTER_MS, direct, wearing,
} from "../src/direct.js";
import { VARIANT_DETAILS } from "../src/labels.js";
import { STATES } from "../src/pet.js";
import { Player } from "../src/player.js";
import { sampleSession } from "../src/sample.js";

const pick = (state, facts = {}, extra = {}) => direct({ state, facts, ...extra }).variant;
const working = (tool, target) => pick("working", {}, { tool, target });

test("every state has at least one version, and most have several", () => {
  assert.deepEqual(Object.keys(VARIANTS).sort(), STATES.filter(s => s !== "working").sort());
  for (const state of STATES.filter(s => s !== "working" && s !== "egg")) assert.ok(VARIANTS[state].length >= 2, state);
});

test("the director only ever picks a listed version", () => {
  const facts = [{}, { since: 1e6 }, { turnTools: 0 }, { said: 1e6 }, { reporting: true }, { failStreak: 9 }, { sadCause: "tests" }, { dizzyCount: 5 },
    { errors: 4 }, { partyCause: "end" }, { passed: 7 }, { ended: true }, { resting: true }, { resting: true, stopped: true }, { pause: 1e6 }, { pause: 1 }, { since: 1e6, left: 0 }, { since: 1e6, left: 1e6 }];
  for (const state of Object.keys(VARIANTS)) for (const f of facts) assert.ok(VARIANTS[state].includes(pick(state, f)), `${state} ${JSON.stringify(f)}`);
  for (const [tool, variants] of Object.entries(TOOL_VARIANTS)) {
    for (const target of ["", "a.md", "npm test", "git status", "x.json", "npm install"]) assert.ok(variants.includes(working(tool, target)), `${tool} ${target}`);
  }
  assert.equal(working("SomethingNew", "x"), "busy");
  assert.equal(direct({ state: "idle" }).variant, "calm", "missing facts are fine");
});

test("thinking: taking in the prompt, calm mid-turn, and further along the longer the silence", () => {
  assert.equal(pick("idle", { turnTools: 0, since: 500 }), "pondering");
  assert.equal(pick("idle", { turnTools: 3, since: 500 }), "calm");
  const steps = [[PUZZLING_AFTER_MS, "puzzling"], [RESTLESS_AFTER_MS, "restless"], [PATIENT_AFTER_MS, "patient"]];
  steps.forEach(([after, variant], i) => {
    assert.equal(pick("idle", { turnTools: 3, since: after }), variant);
    assert.equal(pick("idle", { turnTools: 3, since: after - 1 }), i ? steps[i - 1][1] : "calm");
  });
});

test("your turn is not thinking, and says whether he finished or you stopped him", () => {
  assert.equal(pick("idle", { resting: true, since: 0 }), "done");
  assert.equal(pick("idle", { resting: true, since: 1e6 }), "done", "for as long as it lasts");
  assert.equal(pick("idle", { resting: true, stopped: true }), "stopped");
  assert.equal(pick("idle", { stopped: true, turnTools: 0 }), "pondering", "not once the next turn is going on");
});

test("thinking in a replay: a pause that really was long looks it from its first moment", () => {
  assert.equal(pick("idle", { turnTools: 3, since: 0, pause: LONG_THINK_MS }), "restless");
  assert.equal(pick("idle", { turnTools: 0, since: 0, pause: LONG_THINK_MS }), "restless", "even straight after the prompt");
  assert.equal(pick("idle", { turnTools: 3, since: 0, pause: SETTLE_IN_MS }), "patient");
  assert.equal(pick("idle", { turnTools: 3, since: PATIENT_AFTER_MS, pause: LONG_THINK_MS - 1 }), "puzzling", "and a shorter one never goes further");
  assert.equal(pick("idle", { turnTools: 3, since: PATIENT_AFTER_MS, pause: PUZZLE_MS - 1 }), "calm");
  assert.equal(pick("idle", { turnTools: 0, since: 100, pause: 3000 }), "pondering");
});

test("a step up that would only flash by before the state ends is not taken", () => {
  const waiting = (since, left) => pick("waiting", { since, left });
  assert.equal(waiting(WAVE_AFTER_MS, SWITCH_MIN_MS), "wave");
  assert.equal(waiting(WAVE_AFTER_MS, SWITCH_MIN_MS - 1), "notice", "about to be answered: no wave for a blink");
  assert.equal(waiting(WAVE_AFTER_MS + 300, SWITCH_MIN_MS - 301), "notice", "and it does not change its mind on the way");
  assert.equal(waiting(IMPATIENT_AFTER_MS, 100), "wave");
  assert.equal(waiting(IMPATIENT_AFTER_MS, 5000), "impatient");
  assert.equal(pick("asleep", { since: DEEP_SLEEP_AFTER_MS, left: 200 }), "nap");
  assert.equal(pick("dizzy", { dizzyCount: 1, since: SPINNING_AFTER_MS, left: 200 }), "woozy");
  assert.equal(pick("idle", { turnTools: 3, since: PUZZLING_AFTER_MS, left: 200 }), "calm");
  assert.equal(pick("idle", { turnTools: 3, since: RESTLESS_AFTER_MS, left: 200 }), "puzzling");
  assert.equal(pick("idle", { turnTools: 3, since: RESTLESS_AFTER_MS, left: 2000 }), "restless");
});

test("talking: a quick aside, a longer explanation, or the report at the end of a turn", () => {
  assert.equal(pick("talking", { said: LONG_REPLY_TOKENS - 1 }), "aside");
  assert.equal(pick("talking", { said: LONG_REPLY_TOKENS }), "explain");
  assert.equal(pick("talking", { said: 5, reporting: true }), "report");
  assert.deepEqual(Object.keys(direct({ state: "talking", facts: {} })).sort(), ["since", "variant"]);
});

test("working: the prop follows the kind of file or command", () => {
  assert.equal(working("Read", "src/app.ts"), "code");
  assert.equal(working("Read", "README.md"), "docs");
  assert.equal(working("Read", "package.json"), "data");
  assert.equal(working("Bash", "npm test"), "test");
  assert.equal(working("Bash", "git commit -m x"), "git");
  assert.equal(working("Bash", "npm install left-pad"), "install");
  assert.equal(working("Bash", "ls -la"), "run");
  assert.equal(working("Edit", "a.js"), "diff");
  assert.equal(working("Write", "a.js"), "pencil");
  assert.equal(working("Glob", "**/*.js"), "folders");
  assert.equal(working("WebFetch", "https://example.com"), "download");
  assert.equal(working("Read", "screenshot.png"), "docs");
  assert.equal(working("Bash", "node --test"), "test");
  assert.equal(working("Bash", "grep -rn 'npm test' docs/"), "run", "mentioning the tests is not running them");
  assert.equal(working("SendMessage", ""), "helper");
  assert.equal(working("mcp__files__list", ""), "plug");
});

test("waiting gets more insistent the longer you take", () => {
  assert.equal(pick("waiting", { since: 0 }), "notice");
  assert.equal(pick("waiting", { since: WAVE_AFTER_MS }), "wave");
  assert.equal(pick("waiting", { since: IMPATIENT_AFTER_MS }), "impatient");
});

test("failures: a wince, crushed by failing tests, a raincloud for a streak", () => {
  assert.equal(pick("sad", { failStreak: 1, sadCause: "tool" }), "wince");
  assert.equal(pick("sad", { failStreak: 1, sadCause: "tests" }), "crushed");
  assert.equal(pick("sad", { failStreak: RAINCLOUD_STREAK, sadCause: "tool" }), "raincloud");
});

test("dizzy, sick, party and sleep each follow their cause", () => {
  assert.equal(pick("dizzy", { dizzyCount: 1, since: 100 }), "woozy");
  assert.equal(pick("dizzy", { dizzyCount: 1, since: SPINNING_AFTER_MS }), "spinning");
  assert.equal(pick("dizzy", { dizzyCount: 2, since: 100 }), "spinning");
  assert.equal(pick("sick", { errors: 1 }), "thermometer");
  assert.equal(pick("sick", { errors: 2 }), "fever");
  assert.equal(pick("party", { partyCause: "tests", passed: 1 }), "cheer");
  assert.equal(pick("party", { partyCause: "tests", passed: 2 }), "encore");
  assert.equal(pick("party", { partyCause: "end", passed: 2 }), "victory");
  assert.deepEqual(["commit", "join", "pr", "push", "merge", "release"].map(partyCause => pick("party", { partyCause, passed: 2 })), ["committed", "committed", "opened", "shipped", "shipped", "shipped"]);
  assert.equal(pick("asleep", { since: 100 }), "nap");
  assert.equal(pick("asleep", { since: DEEP_SLEEP_AFTER_MS }), "deep");
  assert.equal(pick("asleep", { ended: true, since: 100 }), "night");
});

test("the wording for each version belongs to a real version", () => {
  const all = new Set([...Object.values(VARIANTS).flat(), ...Object.values(TOOL_VARIANTS).flat()]);
  for (const variant of Object.keys(VARIANT_DETAILS)) assert.ok(all.has(variant), variant);
});

test("the sample session shows plenty of variety", () => {
  const player = new Player();
  player.load(sampleSession());
  const seen = new Set();
  while (!player.ended) { const v = player.snapshot(); seen.add(v.state + ":" + v.act.variant); player.step(50); }
  for (const expected of ["idle:pondering", "idle:calm", "idle:puzzling", "idle:restless", "idle:patient", "working:code", "working:diff", "working:pencil", "working:test",
    "working:globe", "working:helper", "working:checklist", "sad:crushed", "dizzy:woozy", "waiting:notice", "waiting:wave", "sick:thermometer",
    "party:cheer", "party:encore", "party:victory", "asleep:nap", "asleep:deep", "asleep:night", "talking:aside", "talking:explain", "talking:report"]) assert.ok(seen.has(expected), expected + " missing; saw " + [...seen].join(" "));
});

test("a no gets a nod and a compaction a sigh, before anything else he has on his mind", () => {
  assert.equal(pick("idle", { refused: true, turnTools: 3, pause: 60000 }), "nod");
  assert.equal(pick("idle", { relieved: true, turnTools: 3 }), "relieved");
  assert.equal(pick("idle", { relieved: true, resting: true }), "relieved", "also when it was you who had it compacted");
  assert.equal(pick("working", { refused: true, relieved: true }, { tool: "Read", target: "a.js" }), "code", "work goes on");
});

test("only a push on a Friday afternoon makes him sweat", () => {
  const push = (facts, ships = "push") => pick("working", facts, { tool: "Bash", target: "git push", ships });
  assert.equal(push({ isFriday: true }), "friday");
  assert.equal(push({}), "push");
  assert.equal(push({ isFriday: true }, "commit"), "commit");
  assert.equal(push({ isFriday: true }, ""), "git", "a rehearsal is not one");
});

test("what he wears follows from facts: a crown until you write again, a nightcap only in bed, the season under both", () => {
  const all = { crowned: true, isLate: true, isDecember: true };
  assert.equal(wearing({ state: "asleep", facts: all }), "crown");
  assert.equal(wearing({ state: "asleep", facts: { ...all, crowned: false } }), "nightcap");
  assert.equal(wearing({ state: "working", facts: { ...all, crowned: false } }), "festive", "up late is not in bed");
  assert.equal(wearing({ state: "asleep", facts: {} }), "");
  assert.equal(wearing({ state: "egg" }), "");
});

test("whatever is on its way out of the door has a pose of its own, by command or through a connector, but tests come first", () => {
  const poses = { commit: "commit", join: "merge", merge: "merge", push: "push", release: "push", pr: "pr" };
  for (const [ships, pose] of Object.entries(poses)) {
    assert.equal(pick("working", {}, { tool: "Bash", target: "x", kind: "git", ships }), pose);
    assert.equal(pick("working", {}, { tool: "mcp__github__x", target: "", ships }), pose);
  }
  assert.equal(pick("working", {}, { tool: "Bash", target: "npm test && git push", kind: "test", ships: "push" }), "test");
  assert.equal(pick("working", {}, { tool: "Bash", target: "git status", kind: "git", ships: "" }), "git");
  assert.equal(pick("working", {}, { tool: "mcp__github__list", target: "" }), "plug");
  assert.equal(pick("working", {}, { tool: "Bash", target: "x", kind: "run", ships: "constructor" }), "run", "nothing but these");
});
