import assert from "node:assert/strict";
import { test } from "node:test";
import { GAP_MAX, GAP_MIN, REST_MAX, TOOL_MIN, callKey, finalize, restGap, resultKey, squeeze, targetOf } from "../src/events.js";
import { NOD_MS, PARTY_MS, SAD_MS, talkMs } from "../src/rules.js";

/** The replay gaps between consecutive events of a finalized timeline. */
const gapsOf = out => out.slice(1).map((e, i) => e.t - out[i].t);

test("targetOf picks the thing a tool acts on", () => {
  assert.equal(targetOf({ file_path: "a.js", command: "ls" }), "a.js");
  assert.equal(targetOf({ command: "npm test", description: "Run tests" }), "npm test");
  assert.equal(targetOf({ pattern: "foo" }), "foo");
  assert.equal(targetOf({ pattern: "applyDiscount", path: "src" }), "applyDiscount", "a search is named by what is searched for, not where");
  assert.equal(targetOf({ path: "src" }), "src");
  assert.equal(targetOf({ skill: "pdf" }), "pdf");
  assert.equal(targetOf({ todos: [{ content: "x" }] }), "", "lists and objects are not targets");
  assert.equal(targetOf({}), "");
  assert.equal(targetOf(null), "");
  assert.equal(targetOf({ command: "x".repeat(500) }).length, 200);
});

test("finalize adds bookends and rebases to zero", () => {
  const out = finalize([{ t: 5000, type: "prompt" }, { t: 6000, type: "turn_end" }]);
  assert.deepEqual(out.map(e => e.type), ["session_start", "prompt", "turn_end", "session_end"]);
  assert.deepEqual(out.map(e => e.t), [0, 1000, 2000, 4000]);
});

test("finalize sorts by time and keeps the original order for ties", () => {
  const out = finalize([
    { t: 20, type: "tool_end", tool: "B" }, { t: 10, type: "session_start" },
    { t: 20, type: "tool_start", tool: "C" }, { t: 30, type: "session_end" },
  ]);
  assert.deepEqual(out.map(e => e.tool || e.type), ["session_start", "B", "C", "session_end"]);
});

test("the agent's own time passes as it was up to two seconds, then ever more slowly", () => {
  assert.deepEqual([0, 400, 2000].map(squeeze), [0, 400, 2000]);
  assert.deepEqual([4000, 8000, 16000, 32000].map(squeeze), [3000, 4000, 5000, 6000], "each doubling adds a second");
  assert.equal(squeeze(10 * 60 * 1000), GAP_MAX);
  for (const bad of [-5, NaN, undefined]) assert.equal(squeeze(bad), 0);
});

test("finalize squeezes long gaps, stretches tiny ones, and records the real ones", () => {
  const out = finalize([
    { t: 0, type: "session_start" }, { t: 1, type: "assistant_text" },
    { t: 10 * 60 * 1000, type: "assistant_text" }, { t: 10 * 60 * 1000 + 1, type: "session_end" },
  ]);
  assert.deepEqual(out.map(e => e.t), [0, GAP_MIN, GAP_MIN + GAP_MAX, GAP_MIN + GAP_MAX + GAP_MIN]);
  assert.deepEqual(out.map(e => e.real), [0, 1, 10 * 60 * 1000 - 1, 1], "the real gap before each event is kept");
});

test("a tool call stays on screen long enough to see", () => {
  const out = finalize([
    { t: 0, type: "session_start" },
    { t: 1000, type: "tool_start", tool: "Read", target: "a" }, { t: 1005, type: "tool_end", tool: "Read", target: "a" },
    { t: 4005, type: "tool_start", tool: "Bash", target: "sleep 2" }, { t: 6005, type: "tool_end", tool: "Bash", target: "sleep 2" },
    { t: 6015, type: "session_end" },
  ]);
  assert.deepEqual(gapsOf(out), [1000, TOOL_MIN, 2585, 2000, GAP_MIN]);
});

test("calls made in one reply run back to back, and calls made at once start and finish together", () => {
  const start = (t, target, reply) => ({ t, type: "tool_start", tool: "Read", target, reply });
  const end = (t, target, reply) => ({ t, type: "tool_end", tool: "Read", target, reply });
  // One reply, three reads run one after another as they streamed in: no thinking is shown between them.
  const streamed = finalize([{ t: 0, type: "session_start" }, start(1000, "a", 1), end(1010, "a", 1), start(1300, "b", 1), end(1310, "b", 1), start(1500, "c", 1), end(1510, "c", 1)]);
  assert.deepEqual(gapsOf(streamed).slice(0, 6), [1000, TOOL_MIN, 0, TOOL_MIN, 0, TOOL_MIN]);
  // One reply, two reads at once: they start together; results a moment apart land together.
  const parallel = finalize([{ t: 0, type: "session_start" }, start(1000, "a", 1), start(1200, "b", 1), end(1900, "a", 1), end(1950, "b", 1)]);
  assert.deepEqual(gapsOf(parallel).slice(0, 4), [1000, 0, TOOL_MIN, 0]);
  // ...but a result that really came much later is shown later.
  const slow = finalize([{ t: 0, type: "session_start" }, start(1000, "a", 1), start(1200, "b", 1), end(1900, "a", 1), end(4900, "b", 1)]);
  assert.equal(slow[4].t - slow[3].t, squeeze(3000));
  // A call in the next reply comes after a pause for thought, however quick the model was.
  const next = finalize([{ t: 0, type: "session_start" }, start(1000, "a", 1), end(1010, "a", 1), start(1020, "b", 2)]);
  assert.equal(next[3].t - next[2].t, GAP_MIN);
});

test("reactions play in full before the next thing happens", () => {
  const at = (events, i) => { const out = finalize([{ t: 0, type: "session_start" }, ...events]); return out[i + 1].t - out[i].t; };
  const said = { t: 1000, type: "assistant_text", out: 200 }, read = t => ({ t, type: "tool_start", tool: "Read", target: "a" });
  assert.equal(at([said, read(1100)], 1), talkMs(200), "a remark is heard out, longer for a longer one");
  assert.equal(at([{ ...said, final: true }, { t: 1000, type: "turn_end" }], 1), talkMs(200), "the turn ends when the report has been given");
  const failed = { t: 1000, type: "tool_end", tool: "Bash", target: "make", ok: false };
  assert.equal(at([failed, read(1500)], 1), SAD_MS, "an oops");
  const passed = { t: 1000, type: "tool_end", tool: "Bash", target: "npm test", ok: true };
  assert.equal(at([passed, read(2000)], 1), PARTY_MS, "a party");
  assert.equal(at([{ ...failed, rejected: true }, read(1500)], 1), NOD_MS, "a call the user refused is not an oops: he nods");
  assert.equal(at([{ ...passed, target: "git push", ships: "push" }, read(2000)], 1), PARTY_MS, "something is out of the door");
  assert.equal(at([{ ...failed, tool: "AskUserQuestion" }, read(2000)], 1), 1000, "nor is an answer");
});

test("nothing flashes by between a reaction ending and the next event", () => {
  const said = { t: 1000, type: "assistant_text", out: 10 }, talk = talkMs(10);
  const after = real => { const out = finalize([{ t: 0, type: "session_start" }, said, { t: 1000 + real, type: "tool_start", tool: "Read", target: "a" }]); return out[2].t - out[1].t; };
  assert.equal(after(talk + 300), talk, "a sliver of thinking after the remark is dropped");
  assert.equal(after(talk + GAP_MIN + 100), talk + GAP_MIN + 100, "a real pause is kept");
});

test("a turn that ended or failed on the spot shows no pause before it", () => {
  const end = { t: 1000, type: "tool_end", tool: "Read", target: "a", ok: true };
  for (const type of ["turn_end", "error"]) {
    const out = finalize([{ t: 0, type: "session_start" }, end, { t: 1005, type }]);
    assert.equal(out[2].t, out[1].t, type);
  }
});

test("a helper's steps do not hold the main agent up, and are not held up by it", () => {
  const out = finalize([
    { t: 0, type: "session_start" }, { t: 1000, type: "tool_start", tool: "Agent", target: "look" },
    { t: 1100, type: "tool_start", tool: "Read", target: "a", agentId: "h" }, { t: 1150, type: "tool_end", tool: "Read", target: "a", agentId: "h" },
    { t: 1200, type: "tool_end", tool: "Agent", target: "look" },
  ]);
  assert.deepEqual(gapsOf(out).slice(0, 4), [1000, 100, 50, TOOL_MIN - 150]);
});

test("time spent waiting for the user grows slowly with the real wait", () => {
  assert.equal(restGap(10), GAP_MIN);
  assert.equal(restGap(2000), 2000);
  assert.equal(restGap(3000), 3000);
  const waits = [10e3, 30e3, 2 * 60e3, 10 * 60e3, 8 * 3600e3].map(restGap);
  for (let i = 1; i < waits.length; i++) assert.ok(waits[i] >= waits[i - 1]);
  assert.ok(waits[0] > 3000 && waits[1] < 9000 && waits[2] > 10000, waits.join(" "));
  assert.equal(waits[4], REST_MAX);

  const out = finalize([
    { t: 0, type: "session_start" }, { t: 100, type: "turn_end" }, { t: 100 + 600e3, type: "prompt" },
    { t: 700e3, type: "tool_start", tool: "AskUserQuestion" }, { t: 700e3 + 60e3, type: "tool_end", tool: "AskUserQuestion" },
    { t: 761e3, type: "session_end" },
  ]);
  assert.equal(out[2].t - out[1].t, restGap(600e3), "a break before the next prompt");
  assert.equal(out[4].t - out[3].t, restGap(60e3), "time taken to answer a question");

  const asked = finalize([
    { t: 0, type: "session_start" }, { t: 1000, type: "waiting", tool: "Bash", target: "rm x" },
    { t: 91000, type: "tool_start", tool: "Bash", target: "rm x" }, { t: 91000, type: "tool_end", tool: "Bash", target: "rm x" },
  ]);
  assert.deepEqual(gapsOf(asked).slice(1, 3), [restGap(90e3), TOOL_MIN], "time taken to grant a permission, then the call itself");

  const queued = finalize([{ t: 0, type: "session_start" }, { t: 1000, type: "tool_end", tool: "Bash", target: "x" }, { t: 61000, type: "prompt", queued: true }]);
  assert.equal(queued[2].t - queued[1].t, GAP_MAX, "a message delivered mid-turn arrives on the agent's time, not after a rest");
});

test("callKey: equal inputs match, different inputs do not", () => {
  assert.equal(callKey({ file_path: "a.js", offset: 10 }), callKey({ file_path: "a.js", offset: 10 }));
  assert.notEqual(callKey({ file_path: "a.js", offset: 10 }), callKey({ file_path: "a.js", offset: 200 }));
  assert.notEqual(callKey({ file_path: "a.js" }), callKey({ file_path: "b.js" }));
  assert.equal(callKey(null), "");
  assert.equal(callKey("text"), "");
  assert.equal(callKey({}), "", "a call with no input has nothing to tell it apart by");
  const loop = {}; loop.self = loop;
  assert.equal(callKey(loop), "");
});

test("resultKey: the same answer matches, timings aside; a different one does not", () => {
  assert.equal(resultKey("1 failing (0.42s)"), resultKey("1 failing (0.57s)"), "digits are ignored");
  assert.notEqual(resultKey("1 failing"), resultKey("all passing"));
  assert.equal(resultKey([{ type: "text", text: "same" }]), resultKey("same"));
  const picture = data => [{ type: "image", source: { type: "base64", data } }];
  assert.equal(resultKey(picture("abc".repeat(50))), resultKey(picture("abc".repeat(50))));
  assert.notEqual(resultKey(picture("abc".repeat(50))), resultKey(picture("abd".repeat(50))), "two screenshots are two answers");
  const long = "x".repeat(3000), longer = "x".repeat(2500) + "y" + "x".repeat(2500);
  assert.equal(typeof resultKey(long + long), "string");
  assert.notEqual(resultKey(long + long), resultKey(long), "length counts");
  assert.equal(resultKey(longer), resultKey("x".repeat(5001)), "only the two ends of a long answer are looked at");
  for (const nothing of [undefined, null, 42, {}]) assert.equal(resultKey(nothing), "");
});

test("finalize drops malformed events and does not modify its input", () => {
  const input = [{ t: 100, type: "session_start" }, null, { type: "prompt" }, { t: 200, type: "nonsense" }, { t: NaN, type: "prompt" }, { t: 300, type: "session_end" }];
  const copy = JSON.parse(JSON.stringify(input));
  const out = finalize(input);
  assert.deepEqual(out.map(e => e.type), ["session_start", "session_end"]);
  assert.equal(input[0].t, 100);
  assert.equal(JSON.stringify(input), JSON.stringify(copy));
  assert.deepEqual(finalize([]), []);
});
