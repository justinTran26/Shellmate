import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_BUDGET, MOOD_CHEER, MOOD_DROP, MOOD_LIFT, PARTY_MS, Pet, SAD_MS, STATES, TALK_MAX_MS, TALK_MIN_MS, TALK_MS_PER_TOKEN } from "../src/pet.js";
import { NOD_MS, RELIEF_MS } from "../src/rules.js";
import { sampleSession } from "../src/sample.js";

/** Feed events (times in ms) and return the pet. */
function petAfter(...events) {
  const pet = new Pet(10000);
  for (const e of events) pet.feed(e);
  return pet;
}
const start = { t: 0, type: "session_start" };
const tool = (t, name, target) => ({ t, type: "tool_start", tool: name, target });
const done = (t, name, target, ok = true) => ({ t, type: "tool_end", tool: name, target, ok });

test("an unborn pet is an egg, and hatches on the first event", () => {
  const pet = new Pet();
  assert.equal(pet.stateAt(0), "egg");
  pet.feed({ t: 500, type: "session_start" });
  assert.equal(pet.stateAt(500), "idle");
  assert.equal(pet.hatchedAt, 500);
  pet.feed({ t: 900, type: "prompt" });
  assert.equal(pet.hatchedAt, 500, "hatching happens once");
});

test("a running tool means working, and the newest call is the active one", () => {
  const pet = petAfter(start, tool(100, "Read", "a.js"), tool(110, "Grep", "foo"));
  assert.equal(pet.stateAt(120), "working");
  assert.deepEqual([pet.active.tool, pet.active.target, pet.active.t], ["Grep", "foo", 110]);
  pet.feed(done(200, "Read", "a.js"));
  assert.equal(pet.active.tool, "Grep", "ends are matched to their own call");
  pet.feed(done(210, "Grep", "foo"));
  assert.equal(pet.active, null);
  assert.equal(pet.stateAt(220), "idle");
});

test("when the agent says something the pet talks, longer for a longer reply", () => {
  const said = (out, extra = {}) => ({ t: 100, type: "assistant_text", out, ...extra });
  const pet = petAfter(start, { t: 1, type: "prompt" }, said(10));
  assert.equal(pet.stateAt(200), "talking");
  assert.equal(pet.stateAt(100 + TALK_MIN_MS + 10 * TALK_MS_PER_TOKEN - 1), "talking");
  assert.equal(pet.stateAt(100 + TALK_MIN_MS + 10 * TALK_MS_PER_TOKEN), "idle");
  assert.equal(pet.facts(300).since, 200);
  assert.equal(petAfter(start, said(1e6)).talkUntil, 100 + TALK_MAX_MS, "a long reply does not hold the floor forever");
  assert.equal(petAfter(start, said(0, { tokens: 5000 })).stateAt(200), "idle", "thinking without saying anything is not talking");
  assert.equal(petAfter(start, { t: 100, type: "assistant_text", tokens: 500 }).stateAt(200), "talking", "events without a size fall back to tokens");
  assert.equal(petAfter(start, said(50, { agentId: "a1" })).stateAt(200), "idle", "a helper talking to the agent is not talking to you");
});

test("talk is cut short by work or a new prompt, and outlasts the end of the turn", () => {
  const said = { t: 100, type: "assistant_text", out: 500, final: true };
  assert.equal(petAfter(start, said, tool(300, "Read", "a.js"), done(400, "Read", "a.js")).stateAt(500), "idle");
  assert.equal(petAfter(start, said, { t: 300, type: "prompt" }).stateAt(400), "idle");
  const pet = petAfter(start, said, { t: 250, type: "turn_end" });
  assert.equal(pet.stateAt(1000), "talking", "it finishes telling you the result");
  assert.equal(pet.facts(1000).reporting, true);
  assert.equal(pet.stateAt(100 + 500 * TALK_MS_PER_TOKEN + TALK_MIN_MS + 1), "asleep", "and then it is done");
});

test("tokens are counted, and are not an animation", () => {
  const pet = petAfter(start, { t: 1, type: "prompt" }, { ...tool(100, "Read", "a.js"), tokens: 2500 }, { t: 200, type: "tool_end", tool: "Read", target: "a.js", tokens: 900000 });
  assert.equal(pet.spent, 902500);
  assert.equal(pet.stateAt(300), "idle");
});

test("a failed tool is sad for a while", () => {
  const pet = petAfter(start, tool(100, "Bash", "make"), done(200, "Bash", "make", false));
  assert.equal(pet.stateAt(200), "sad");
  assert.equal(pet.stateAt(200 + SAD_MS), "idle");
  assert.equal(pet.failed, 1);
});

test("passing tests throw a party; other successful commands do not", () => {
  const pet = petAfter(start, tool(100, "Bash", "npm run lint"), done(200, "Bash", "npm run lint"));
  assert.equal(pet.stateAt(200), "idle");
  pet.feed(tool(300, "Bash", "npm test")); pet.feed(done(400, "Bash", "npm test"));
  assert.equal(pet.stateAt(400), "party");
  assert.equal(pet.stateAt(400 + PARTY_MS), "idle");
  assert.equal(pet.passed, 1);
});

test("failing tests are sad, not a party", () => {
  const pet = petAfter(start, tool(100, "Bash", "npm test"), done(200, "Bash", "npm test", false));
  assert.equal(pet.stateAt(250), "sad");
  assert.equal(pet.passed, 0);
});

test("going in circles is dizzy until something different happens", () => {
  const pet = petAfter(start, tool(1, "Read", "a.js"), done(2, "Read", "a.js"), tool(3, "Read", "a.js"), done(4, "Read", "a.js"));
  assert.equal(pet.stateAt(5), "idle");
  pet.feed(tool(6, "Read", "a.js"));
  assert.equal(pet.stateAt(7), "dizzy");
  pet.feed(done(8, "Read", "a.js"));
  assert.equal(pet.stateAt(9), "dizzy", "still dizzy between calls");
  pet.feed(tool(10, "Read", "a.js"));
  assert.equal(pet.dizzyCount, 1, "one dizzy spell is counted once");
  pet.feed(tool(11, "Edit", "a.js"));
  assert.equal(pet.stateAt(12), "working");
});

test("dizziness does not outlive the turn", () => {
  const loop = [1, 3, 5].flatMap(t => [tool(t, "Bash", "ls"), done(t + 1, "Bash", "ls")]);
  assert.equal(petAfter(start, ...loop).stateAt(7), "dizzy");
  assert.equal(petAfter(start, ...loop, { t: 10, type: "turn_end" }).stateAt(11), "asleep");
  assert.equal(petAfter(start, ...loop, { t: 10, type: "prompt" }).stateAt(11), "idle");
  const ended = petAfter(start, ...loop, { t: 10, type: "session_end" });
  assert.equal(ended.stateAt(10 + PARTY_MS), "asleep");
});

test("a new prompt starts loop detection afresh", () => {
  const pet = petAfter(start, tool(1, "Bash", "ls"), tool(2, "Bash", "ls"), { t: 3, type: "prompt" }, tool(4, "Bash", "ls"));
  assert.equal(pet.stateAt(5), "working");
});

test("waiting lasts until the next action", () => {
  const pet = petAfter(start, { t: 10, type: "waiting" });
  assert.equal(pet.stateAt(99999), "waiting");
  pet.feed(tool(20, "Bash", "ls"));
  assert.equal(pet.stateAt(21), "working");
});

test("an API error makes it sick until the next prompt", () => {
  const pet = petAfter(start, tool(1, "Bash", "ls"), { t: 10, type: "error" });
  assert.equal(pet.stateAt(99999), "sick");
  assert.equal(pet.active, null);
  pet.feed({ t: 20, type: "prompt" });
  assert.equal(pet.stateAt(21), "idle");
});

test("it thinks only while a turn is in progress: it dozes off when the turn ends, and wakes on a prompt", () => {
  const pet = petAfter(start, { t: 50, type: "prompt" });
  assert.equal(pet.stateAt(99), "idle");
  pet.feed({ t: 100, type: "turn_end" });
  assert.equal(pet.stateAt(100), "asleep", "there is nothing left to think about");
  pet.feed({ t: 9000, type: "prompt" });
  assert.equal(pet.stateAt(9001), "idle");
  const stopped = petAfter(start, { t: 50, type: "prompt" }, tool(60, "Bash", "sleep 99"), { t: 100, type: "turn_end", interrupted: true });
  assert.equal(stopped.stateAt(101), "asleep", "an interrupted turn is over too");
  assert.equal(stopped.active, null);
});

test("a clean session end is a party, then sleep; an errored one is not", () => {
  const clean = petAfter(start, { t: 100, type: "session_end" });
  assert.equal(clean.stateAt(101), "party");
  assert.equal(clean.stateAt(100 + PARTY_MS), "asleep");
  const errored = petAfter(start, { t: 50, type: "error" }, { t: 100, type: "session_end" });
  assert.equal(errored.stateAt(101), "sick");
});

test("with helpers still out when the turn ends it swarms, and is done when the last one is", () => {
  const pet = petAfter(start, { t: 10, type: "prompt" }, { t: 100, type: "turn_end", helpers: 2 });
  assert.deepEqual([pet.stateAt(101), pet.sinceAt(600)], ["swarming", 500]);
  pet.feed({ t: 2000, type: "helpers", count: 1 });
  assert.deepEqual([pet.stateAt(2001), pet.swarm], ["swarming", 1]);
  // Your next prompt is his turn again; the helpers are still counted, and he swarms again after it.
  pet.feed({ t: 3000, type: "prompt" });
  assert.equal(pet.stateAt(3001), "idle");
  pet.feed({ t: 4000, type: "turn_end" });   // a turn end that does not say leaves the count as it was
  assert.equal(pet.stateAt(4001), "swarming");
  pet.feed({ t: 5000, type: "helpers", count: 0 });
  assert.deepEqual([pet.stateAt(5001), pet.sinceAt(5400)], ["asleep", 400], "asleep since the last helper came back");
  // Something to say, a party or a question comes first.
  const busy = petAfter(start, { t: 10, type: "prompt" }, { t: 100, type: "turn_end", helpers: 1 });
  busy.talkUntil = 500;
  assert.deepEqual([busy.stateAt(200), busy.stateAt(600)], ["talking", "swarming"]);
  assert.equal(petAfter(start, { t: 100, type: "turn_end", helpers: 0 }).stateAt(101), "asleep");
  assert.equal(petAfter(start, { t: 100, type: "turn_end", helpers: 3 }, { t: 200, type: "session_end" }).swarm, 0);
});

test("priority: waiting beats party beats sick beats dizzy beats sad beats working beats talking", () => {
  const pet = petAfter(start);
  pet.talkUntil = 1000;
  assert.equal(pet.stateAt(1), "talking");
  pet.stack.push({ tool: "Bash", target: "x" });
  assert.equal(pet.stateAt(1), "working");
  pet.sadUntil = 1000;
  assert.equal(pet.stateAt(1), "sad");
  pet.dizzy = true;
  assert.equal(pet.stateAt(1), "dizzy");
  pet.sick = true;
  assert.equal(pet.stateAt(1), "sick");
  pet.partyUntil = 1000;
  assert.equal(pet.stateAt(1), "party");
  pet.asks.push({ tool: "", target: "" });
  assert.equal(pet.stateAt(1), "waiting", "it is stuck until you answer, however it feels");
});

test("a question in the middle of a party is not kept waiting, and the party goes on once it is answered", () => {
  const pet = petAfter(start, tool(1, "Bash", "npm test"), done(2, "Bash", "npm test"));
  assert.equal(pet.stateAt(3), "party");
  pet.feed({ t: 500, type: "waiting", tool: "Bash", target: "git push", id: 7 });
  assert.equal(pet.stateAt(501), "waiting");
  pet.feed({ t: 900, type: "waiting", done: true, id: 7 });
  assert.equal(pet.stateAt(901), "party");
});

test("it is known whether a turn ended by itself or was stopped, until the next one", () => {
  const pet = petAfter(start, { t: 10, type: "prompt" }, { t: 100, type: "turn_end", interrupted: true });
  assert.equal(pet.facts(101).stopped, true);
  pet.feed({ t: 200, type: "prompt" }); pet.feed({ t: 300, type: "turn_end" });
  assert.equal(pet.facts(301).stopped, false);
});

test("helpers come and go with Agent calls and subagent events", () => {
  const pet = petAfter(start, tool(1, "Agent", "look around"));
  assert.equal(pet.babies, 1);
  pet.feed(done(2, "Agent", "look around"));
  assert.equal(pet.babies, 0);
  pet.feed({ t: 3, type: "subagent_start" }); pet.feed({ t: 4, type: "subagent_start" }); pet.feed({ t: 5, type: "subagent_end" });
  assert.equal(pet.babies, 1);
  pet.feed({ t: 6, type: "turn_end" });
  assert.equal(pet.babies, 0, "nobody is left behind when the turn ends");
});

test("stats: fullness follows context, mood follows results, energy drains with tokens", () => {
  const pet = petAfter(start, { t: 1, type: "assistant_text", tokens: 5000, contextUsed: 0.4 });
  assert.deepEqual(pet.stats().fullness, 0.4);
  assert.equal(pet.stats().mood, 1);
  assert.ok(Math.abs(pet.stats().energy - (1 - 5000 / (MIN_BUDGET * 1.05))) < 1e-9, "a short session does not wear it out");
  const long = new Pet(4e6);
  long.feed(start); long.feed({ t: 1, type: "assistant_text", tokens: 2e6 });
  assert.ok(Math.abs(long.stats().energy - (1 - 2 / 4.2)) < 1e-9, "a long one drains towards its own total");
  pet.feed(done(2, "Bash", "a", false)); pet.feed(done(3, "Bash", "b", true));
  assert.ok(Math.abs(pet.stats().mood - (1 - MOOD_DROP + MOOD_LIFT)) < 1e-9);
  pet.feed({ t: 4, type: "assistant_text", contextUsed: 0.9, agentId: "a1" });
  assert.equal(pet.stats().fullness, 0.4, "subagent context does not fill the pet");
  pet.feed({ t: 5, type: "compact" });
  assert.ok(Math.abs(pet.stats().fullness - 0.12) < 1e-9);
  pet.feed({ t: 6, type: "compact", contextUsed: 0.05 });
  assert.equal(pet.stats().fullness, 0.05);
});

test("reset returns to an egg but keeps the budget", () => {
  const pet = petAfter(start, tool(1, "Bash", "ls"));
  pet.reset();
  assert.equal(pet.stateAt(0), "egg");
  assert.equal(pet.budget, 10000);
  assert.equal(pet.active, null);
});

test("the built-in sample visits every state", () => {
  const events = sampleSession();
  const pet = new Pet(1);
  const seen = new Set();
  const end = events[events.length - 1].t + 6000;
  let i = 0;
  for (let t = 0; t <= end; t += 50) {
    while (i < events.length && events[i].t <= t) pet.feed(events[i++]);
    seen.add(pet.stateAt(t));
  }
  assert.deepEqual([...seen].sort(), [...STATES].sort());
});

test("facts: how long the current state has lasted", () => {
  const pet = petAfter(start, { t: 100, type: "prompt" }, tool(1000, "Bash", "ls"));
  assert.equal(pet.facts(1700).since, 700, "working: since the tool started");
  pet.feed(done(2000, "Bash", "ls"));
  assert.equal(pet.facts(2600).since, 600, "idle: since the last thing on screen finished");
  pet.feed({ t: 2700, type: "assistant_text", out: 0, tokens: 900 }); pet.feed({ t: 2800, type: "tool_start", tool: "Grep", target: "x", agentId: "h" });
  assert.equal(pet.facts(2900).since, 900, "silent thinking and a helper's steps do not restart the clock");
  pet.feed({ t: 3000, type: "waiting" }); pet.feed({ t: 3500, type: "waiting" });
  assert.equal(pet.facts(8000).since, 5000, "waiting: since the first request");
  pet.feed({ t: 9000, type: "turn_end" });
  assert.equal(pet.facts(9250).since, 250, "asleep: since it nodded off");
  pet.feed({ t: 20000, type: "error" });
  assert.equal(pet.facts(20400).since, 400);
});

test("facts: streaks, causes and counts", () => {
  const pet = petAfter(start, { t: 1, type: "prompt" });
  assert.equal(pet.facts(2).turnTools, 0);
  pet.feed(tool(10, "Bash", "make")); pet.feed(done(20, "Bash", "make", false));
  pet.feed(tool(30, "Bash", "npm test")); pet.feed(done(40, "Bash", "npm test", false));
  assert.deepEqual([pet.facts(41).failStreak, pet.facts(41).sadCause, pet.facts(41).turnTools], [2, "tests", 2]);
  pet.feed(tool(50, "Bash", "npm test")); pet.feed(done(60, "Bash", "npm test"));
  assert.deepEqual([pet.facts(61).failStreak, pet.facts(61).partyCause, pet.facts(61).passed], [0, "tests", 1]);
  pet.feed({ t: 70, type: "assistant_text", tokens: 4200 });
  assert.deepEqual([pet.facts(71).said, pet.facts(71).reporting], [4200, false]);
  pet.feed({ t: 80, type: "prompt" });
  assert.equal(pet.facts(81).turnTools, 0, "a new turn starts counting again");
  pet.feed({ t: 90, type: "session_end" });
  assert.deepEqual([pet.facts(91).partyCause, pet.facts(91).ended], ["end", true]);
});

test("a question to the user means waiting, and the answer is never a failure", () => {
  const pet = petAfter(start, { t: 1, type: "prompt" }, tool(10, "AskUserQuestion", ""));
  assert.equal(pet.stateAt(20), "waiting");
  assert.equal(pet.facts(4010).since, 4000);
  pet.feed(done(5000, "AskUserQuestion", "", false));
  assert.equal(pet.stateAt(5001), "idle", "declining is an answer, not an error");
  assert.deepEqual([pet.failed, pet.stats().mood], [0, 1]);
  const plan = petAfter(start, tool(10, "ExitPlanMode", ""));
  assert.equal(plan.stateAt(11), "waiting");
});

test("fixing and re-running is not dizzy; repeating the very same call is", () => {
  const steps = [];
  for (let i = 0; i < 4; i++) steps.push(tool(i * 10, "Bash", "npm test"), done(i * 10 + 1, "Bash", "npm test", false), tool(i * 10 + 2, "Edit", "a.js"), done(i * 10 + 3, "Edit", "a.js"));
  assert.equal(petAfter(start, ...steps).dizzyCount, 0);
  const keyed = (t, key) => ({ ...tool(t, "Read", "big.js"), key });
  assert.equal(petAfter(start, keyed(1, "a"), keyed(2, "b"), keyed(3, "c")).dizzyCount, 0, "different parts of one file");
  assert.equal(petAfter(start, keyed(1, "a"), keyed(2, "a"), keyed(3, "a")).stateAt(4), "dizzy");
  const todos = [1, 2, 3, 4].map(t => tool(t, "TodoWrite", ""));
  assert.equal(petAfter(start, ...todos).dizzyCount, 0);
});

test("helper tools by any name bring a baby", () => {
  assert.equal(petAfter(start, tool(1, "Task", "x")).babies, 1);
  assert.equal(petAfter(start, tool(1, "Agent", "x"), done(2, "Agent", "x")).babies, 0);
});

test("mood dips with each failure and comes back with each success", () => {
  const pet = petAfter(start);
  const fail = t => pet.feed(done(t, "Bash", "make", false)), ok = t => pet.feed(done(t, "Bash", "make", true));
  fail(1);
  assert.equal(pet.stats().mood, 1 - MOOD_DROP, "one failure early on is a dip, not a collapse");
  fail(2); fail(3);
  assert.ok(pet.stats().mood < 0.5, "three in a row and it is glum");
  for (let t = 4; t < 9; t++) ok(t);
  assert.ok(Math.abs(pet.stats().mood - (1 - 3 * MOOD_DROP + 5 * MOOD_LIFT)) < 1e-9);
  pet.feed(done(10, "Bash", "npm test", true));
  assert.ok(Math.abs(pet.stats().mood - (1 - 3 * MOOD_DROP + 5 * MOOD_LIFT + MOOD_CHEER)) < 1e-9, "passing tests cheer it up faster");
  for (let t = 11; t < 60; t++) ok(t);
  assert.equal(pet.stats().mood, 1, "never above full");
  for (let t = 60; t < 70; t++) fail(t);
  assert.equal(pet.stats().mood, 0, "never below empty");
});

test("ends are paired with their own call by id, even among identical calls", () => {
  const call = (t, id) => ({ ...tool(t, "Read", "a.js"), id }), end = (t, id, extra = {}) => ({ ...done(t, "Read", "a.js"), id, ...extra });
  const pet = petAfter(start, call(1, 1), call(2, 2), { ...tool(3, "Bash", "ls"), id: 3 });
  pet.feed(end(4, 1));
  assert.deepEqual(pet.stack.map(c => c.id), [2, 3]);
  pet.feed(end(5, 99));
  assert.deepEqual(pet.stack.map(c => c.id), [2, 3], "an end for a call that never started removes nothing");
  pet.feed({ ...done(6, "Bash", "ls"), id: 3 }); pet.feed(end(7, 2));
  assert.equal(pet.active, null);
});

test("a call the user refused, or one that was cut short, is not a failure", () => {
  const pet = petAfter(start, tool(1, "Bash", "rm -rf x"), { ...done(2, "Bash", "rm -rf x", false), rejected: true }, tool(3, "Read", "a.js"), { ...done(4, "Read", "a.js"), cancelled: true });
  assert.equal(pet.stateAt(5), "idle");
  assert.deepEqual([pet.failed, pet.failStreak, pet.stats().mood, pet.active], [0, 0, 1, null]);
});

test("a permission request waits for its own call, whatever else is going on", () => {
  const pet = petAfter(start, { t: 1, type: "prompt" }, { t: 10, type: "waiting", tool: "Bash", target: "npm publish", id: 7 });
  assert.equal(pet.stateAt(20), "waiting");
  assert.deepEqual(pet.asking, { id: 7, tool: "Bash", target: "npm publish", ships: "", card: "" });
  pet.feed({ ...tool(30, "Read", "a.js"), id: 8 }); pet.feed({ ...done(40, "Read", "a.js"), id: 8 });
  assert.equal(pet.stateAt(50), "waiting", "another call starting and finishing does not answer it");
  assert.equal(pet.facts(4010).since, 4000);
  pet.feed({ ...tool(5000, "Bash", "npm publish"), id: 7 });
  assert.equal(pet.stateAt(5001), "working", "granted: the call runs");
  assert.equal(pet.asking, null);
  const refused = petAfter(start, { t: 10, type: "waiting", tool: "Bash", target: "rm -rf /", id: 3 }, { ...done(900, "Bash", "rm -rf /", false), id: 3, rejected: true });
  assert.equal(refused.stateAt(901), "idle", "refused: the wait is over, and nothing failed");
  assert.equal(refused.failed, 0);
});

test("a helper's own steps are counted but change nothing on screen", () => {
  const pet = petAfter(start, { t: 1, type: "prompt" }, tool(10, "Agent", "look around"),
    { ...tool(20, "Bash", "npm test"), agentId: "h", tokens: 700 }, { ...done(30, "Bash", "npm test", false), agentId: "h" }, { t: 40, type: "turn_end", agentId: "h" });
  assert.deepEqual([pet.stateAt(50), pet.active.tool, pet.stack.length, pet.failed, pet.spent, pet.turnActive], ["working", "Agent", 1, 0, 700, true]);
});

test("the same call is only a loop if it keeps getting the same answer", () => {
  const call = t => ({ ...tool(t, "Bash", "cat build.log"), key: "k" }), back = (t, result) => ({ ...done(t, "Bash", "cat build.log"), key: "k", result });
  const polling = petAfter(start, call(1), back(2, "10%"), call(3), back(4, "60%"), call(5), back(6, "done"), call(7));
  assert.deepEqual([polling.stateAt(8), polling.dizzyCount], ["working", 0], "checking on something that moves is not going in circles");
  const stuck = petAfter(start, call(1), back(2, "same"), call(3), back(4, "same"), call(5));
  assert.deepEqual([stuck.stateAt(6), stuck.dizzyCount], ["dizzy", 1]);
  stuck.feed(back(7, "different at last"));
  assert.equal(stuck.stateAt(8), "idle", "a new answer breaks the spell");
});

test("an API error remembers what kind it was", () => {
  assert.equal(petAfter(start, { t: 5, type: "error", reason: "rate_limit" }).facts(6).sickCause, "rate_limit");
  assert.equal(petAfter(start, { t: 5, type: "error" }).facts(6).sickCause, "");
});

test("he celebrates what is out of the door, and tests that passed on the way are part of that", () => {
  const ship = (ships, target = "git push") => ({ ...done(200, "Bash", target), ships });
  for (const ships of ["commit", "join", "push", "pr", "merge", "release"]) {
    const pet = petAfter(start, { ...tool(100, "Bash", "git push"), ships }, ship(ships));
    assert.equal(pet.stateAt(201), "party", ships);
    assert.equal(pet.facts(201).partyCause, ships);
    assert.equal(pet.stateAt(200 + PARTY_MS), "idle");
  }
  const both = petAfter(start, tool(100, "Bash", "npm test && git push"), ship("push", "npm test && git push"));
  assert.deepEqual([both.passed, both.facts(201).partyCause], [1, "push"]);
  const failed = petAfter(start, tool(100, "Bash", "git push"), { ...ship("push"), ok: false });
  assert.equal(failed.stateAt(201), "sad");
});

test("every tenth passing test run is crowned, until you write again", () => {
  const pet = petAfter(start), run = t => { pet.feed(tool(t, "Bash", "npm test")); pet.feed(done(t + 10, "Bash", "npm test")); return pet.facts(t + 11).crowned; };
  const runs = Array.from({ length: 12 }, (_, i) => run(1000 * (i + 1)));
  assert.deepEqual(runs.flatMap((is, i) => (is ? [i + 1] : [])), [10, 11, 12], "from the tenth on, in this turn");
  pet.feed({ t: 20000, type: "prompt" });
  assert.equal(pet.facts(20001).crowned, false);
});

test("a no and a compaction are remembered for a moment", () => {
  const no = petAfter(start, tool(100, "Bash", "rm -rf build"), { ...done(200, "Bash", "rm -rf build", false), rejected: true });
  assert.deepEqual([no.facts(200).refused, no.facts(200 + NOD_MS).refused], [true, false]);
  no.feed({ t: 300, type: "prompt" });
  assert.equal(no.facts(301).refused, false, "you have written since: that is what he thinks about");
  const roomy = petAfter(start, { t: 100, type: "compact" });
  assert.deepEqual([roomy.facts(101).relieved, roomy.facts(100 + RELIEF_MS).relieved, petAfter(start).facts(1).relieved], [true, false, false]);
});

test("a turn that ended with a question waits for you, once he has celebrated and said his piece, until you write again", () => {
  const turn = (...more) => petAfter(start, { t: 1, type: "prompt" }, ...more), ended = { t: 1000, type: "turn_end", question: "Commit this work?" };
  const pet = turn(ended);
  assert.equal(pet.stateAt(1001), "waiting");
  assert.equal(pet.facts(1001).asked, true);
  assert.equal(pet.asking, null, "nothing stands still for it");
  assert.equal(pet.stateAt(1000 + 3_600_000), "waiting", "however long you take");
  pet.feed({ t: 5000, type: "prompt" });
  assert.deepEqual([pet.stateAt(5001), pet.question], ["idle", ""]);
  const shipped = turn({ ...tool(100, "Bash", "git commit"), ships: "commit" }, { ...done(990, "Bash", "git commit"), ships: "commit" }, { ...ended, question: "Push it?" });
  assert.equal(shipped.stateAt(1001), "party");
  assert.equal(shipped.stateAt(990 + PARTY_MS), "waiting");
  assert.equal(turn({ t: 1000, type: "turn_end" }).facts(1001).asked, false);
});

test("a failure says what was not shipped", () => {
  const failed = ships => petAfter(start, { ...tool(100, "Bash", "x"), ships }, { ...done(200, "Bash", "x", false), ...(ships && { ships }) }).facts(201).sadCause;
  assert.deepEqual([failed("push"), failed("pr"), failed("")], ["push", "pr", "tool"]);
});

test("what goes on in the background is no reason to celebrate yet, nor to be sad", () => {
  const pet = petAfter(start, { t: 1, type: "prompt" }, { ...tool(100, "Bash", "npm test"), kind: "test" }, { ...done(200, "Bash", "npm test"), kind: "test", later: true });
  assert.notEqual(pet.stateAt(201), "party");
  assert.equal(pet.passed + pet.failed, 0);
});

test("he is sad about what failed, not about what the command is known for", () => {
  const cause = blame => petAfter(start, { ...tool(100, "Bash", "x"), kind: "test", ships: "push" }, { ...done(200, "Bash", "x", false), kind: "test", blame }).facts(201).sadCause;
  assert.deepEqual([cause("tests"), cause("push"), cause("")], ["tests", "push", "tool"]);
});
