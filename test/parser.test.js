import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GAP_MAX, REST_MAX, callKey, restGap } from "../src/events.js";
import { CONTEXT_LIMITS, chatTitle, inferContextLimit, parseTranscript } from "../src/parser.js";

const fixture = readFileSync(new URL("../fixtures/sample-session.jsonl", import.meta.url), "utf8");

test("the fixture transcript becomes the expected events", () => {
  const ev = parseTranscript(fixture);
  assert.deepEqual(ev.map(e => [e.type, e.tool || "", e.target || ""].join(" ").trim()), [
    "session_start",
    "prompt",
    "assistant_text",
    "tool_start Read src/discount.js",
    "tool_end Read src/discount.js",
    "tool_start Bash npm test",
    "tool_end Bash npm test",
    "tool_start Grep toFixed",
    "tool_end Grep toFixed",
    "compact",
    "tool_start Bash npm test",
    "tool_end Bash npm test",
    "assistant_text",
    "turn_end",
    "prompt",
    "error",
    "session_end",
  ]);
});

test("usage repeated across lines of one response is counted once", () => {
  const ev = parseTranscript(fixture);
  const first = ev.find(e => e.type === "assistant_text");
  const read = ev.find(e => e.tool === "Read" && e.type === "tool_start");
  assert.equal(first.tokens, 52);
  assert.ok(Math.abs(first.contextUsed - 20012 / CONTEXT_LIMITS[0]) < 1e-9);
  assert.equal(read.tokens, undefined);
  assert.equal(ev.reduce((n, e) => n + (e.tokens || 0), 0), 52 + (38 + 500) + 25 + 31 + 64, "input written to the cache is spent too; input re-read from it is not");
});

test("tool results carry success or failure back to their call", () => {
  const ends = parseTranscript(fixture).filter(e => e.type === "tool_end");
  assert.deepEqual(ends.map(e => e.ok), [true, false, true, true]);
});

test("subagent lines are tagged and do not fill the main context", () => {
  const grep = parseTranscript(fixture).find(e => e.tool === "Grep" && e.type === "tool_start");
  assert.equal(grep.agentId, "a1");
  assert.equal(grep.contextUsed, undefined);
  assert.equal(grep.tokens, 25);
});

test("the timeline starts at zero and long pauses are shortened", () => {
  const ev = parseTranscript(fixture);
  assert.equal(ev[0].t, 0);
  for (let i = 1; i < ev.length; i++) assert.ok(ev[i].t - ev[i - 1].t <= (ev[i].type === "prompt" ? REST_MAX : GAP_MAX));
  const secondPrompt = ev.filter(e => e.type === "prompt")[1];
  const turnEnd = ev.find(e => e.type === "turn_end");
  assert.equal(secondPrompt.t - turnEnd.t, restGap(5 * 60 * 1000), "a five minute break is shortened");
});

const line = o => JSON.stringify({ timestamp: "2026-01-01T00:00:00Z", ...o });
const reply = (usage, content, extra = {}) => line({ type: "assistant", message: { id: "m" + Math.random(), usage, content }, ...extra });

test("the context window size is inferred from the fullest moment", () => {
  assert.equal(inferContextLimit(0), CONTEXT_LIMITS[0]);
  assert.equal(inferContextLimit(200000), 200000);
  assert.equal(inferContextLimit(200001), 1000000);
  assert.equal(inferContextLimit(5e6), 1000000);
  const text = [{ type: "text", text: "hi" }];
  const small = parseTranscript([reply({ input_tokens: 50000 }, text), reply({ input_tokens: 100000 }, text)].join("\n"));
  assert.deepEqual(small.filter(e => e.contextUsed !== undefined).map(e => e.contextUsed), [0.25, 0.5]);
  const big = parseTranscript([reply({ input_tokens: 50000 }, text), reply({ cache_read_input_tokens: 400000 }, text)].join("\n"));
  assert.deepEqual(big.filter(e => e.contextUsed !== undefined).map(e => e.contextUsed), [0.05, 0.4], "over 200k means a bigger window all along");
});

test("a helper agent's own transcript plays as a session of its own", () => {
  const use = { type: "tool_use", id: "t1", name: "Read", input: { file_path: "a.js" } };
  const lines = [
    line({ type: "user", isSidechain: true, agentId: "a1", message: { content: "look into this" } }),
    reply({ input_tokens: 100000, output_tokens: 10 }, [use], { isSidechain: true, agentId: "a1" }),
    line({ type: "user", isSidechain: true, agentId: "a1", message: { content: [{ type: "tool_result", tool_use_id: "t1" }] } }),
  ];
  const ev = parseTranscript(lines.join("\n"));
  assert.deepEqual(ev.map(e => e.type), ["session_start", "prompt", "tool_start", "tool_end", "session_end"]);
  assert.equal(ev[1].from, "agent", "its prompt is the task it was handed, not something the user typed");
  assert.equal(ev[2].agentId, null);
  assert.equal(ev[2].contextUsed, 0.5);
});

test("each tool call carries a key that identifies the exact call", () => {
  const read = offset => ({ type: "tool_use", id: "t" + offset, name: "Read", input: { file_path: "big.js", offset } });
  const ev = parseTranscript(reply({ input_tokens: 1 }, [read(0), read(500), read(0)]));
  const keys = ev.filter(e => e.type === "tool_start").map(e => e.key);
  assert.equal(keys[0], callKey({ file_path: "big.js", offset: 0 }));
  assert.equal(keys[0], keys[2]);
  assert.notEqual(keys[0], keys[1]);
});

test("the context limit is configurable", () => {
  const first = parseTranscript(fixture, { contextLimit: 40024 }).find(e => e.type === "assistant_text");
  assert.equal(first.contextUsed, 0.5);
});

test("files already in the normalized format pass straight through", () => {
  const lines = [{ t: 1000, type: "session_start" }, { t: 2000, type: "tool_start", tool: "Bash", target: "ls" }, { t: 3000, type: "session_end" }];
  const expected = ["session_start", "tool_start", "session_end"];
  assert.deepEqual(parseTranscript(lines.map(l => JSON.stringify(l)).join("\n")).map(e => e.type), expected);
  assert.deepEqual(parseTranscript(JSON.stringify(lines)).map(e => e.type), expected);
});

test("junk never throws and yields nothing", () => {
  for (const text of ["", "   \n\n", "not json at all", "[1, 2, 3]", "{\"type\":\"user\"}", "[broken", "null", "{\"type\":\"assistant\",\"message\":{\"content\":\"text\"}}"]) {
    assert.deepEqual(parseTranscript(text), [], JSON.stringify(text));
  }
});

test("windows line endings are fine", () => {
  assert.equal(parseTranscript(fixture.replace(/\n/g, "\r\n")).length, parseTranscript(fixture).length);
});

/* ---- small hand-written transcripts, one per thing the real format does ---- */

const T0 = Date.parse("2026-02-01T09:00:00Z");
const at = (sec, o) => JSON.stringify({ timestamp: new Date(T0 + sec * 1000).toISOString(), ...o });
const user = (sec, content, extra = {}) => at(sec, { type: "user", message: { role: "user", content }, ...extra });
const says = (sec, id, content, stop = "tool_use", extra = {}) => at(sec, { type: "assistant", message: { id, role: "assistant", content, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 20 } }, ...extra });
const text = t => ({ type: "text", text: t });
const thinking = { type: "thinking", thinking: "hmm" };
const use = (id, name = "Read", input = { file_path: id + ".js" }) => ({ type: "tool_use", id, name, input });
const result = (id, content = "ok", extra = {}) => ({ type: "tool_result", tool_use_id: id, content, ...extra });
const parse = (...lines) => parseTranscript(lines.join("\n"));
/** A compact picture of a timeline: "tool_start Read a.js", "prompt queued", "turn_end interrupted"... */
const shape = ev => ev.slice(1, -1).map(e => [e.type, e.tool, e.target, ...["final", "from", "command", "queued", "interrupted", "rejected", "cancelled", "reason"].filter(k => e[k]).map(k => e[k] === true ? k : e[k])]
  .filter(Boolean).join(" "));

test("a reply written as several lines is one reply: counted once, ending the turn once, after its last word", () => {
  const usage = out => ({ input_tokens: 10, cache_creation_input_tokens: 100, output_tokens: out });
  const line = (sec, block, out) => at(sec, { type: "assistant", message: { id: "m1", content: [block], stop_reason: "end_turn", usage: usage(out) } });
  const ev = parse(user(0, "hello"), line(4, thinking, 3), line(5, text("All done."), 40));
  assert.deepEqual(shape(ev), ["prompt", "assistant_text final", "turn_end"]);
  assert.equal(ev[2].tokens, 150, "the largest count among its lines is the reply's");
  assert.equal(ev.reduce((n, e) => n + (e.tokens || 0), 0), 150);
  assert.equal(ev[2].real, 5000, "silent thinking is part of the pause before the reply, not an event of its own");
});

test("a reply that only thought still counts its tokens", () => {
  const ev = parse(user(0, "hello"), says(3, "m1", [thinking], "tool_use"), says(6, "m2", [use("t1")]), user(7, [result("t1")]));
  assert.deepEqual(ev.slice(2, 4).map(e => [e.type, e.out, e.tokens]), [["assistant_text", 0, 30], ["tool_start", undefined, 30]]);
});

test("only the last text of a turn-ending reply is its report", () => {
  const ev = parse(user(0, "go"), says(2, "m1", [text("Reading it first."), use("t1")]), user(3, [result("t1")]),
    says(5, "m2", [text("First point.")], "end_turn"), says(6, "m2", [text("Second point.")], "end_turn"));
  assert.deepEqual(ev.filter(e => e.type === "assistant_text").map(e => e.final), [false, false, true]);
  assert.equal(ev.filter(e => e.type === "turn_end").length, 1);
});

test("where the stop reason is missing, a reply that called no tools and was not followed up ended the turn", () => {
  const ev = parse(user(0, "go"), says(2, "m1", [text("Looking."), use("t1")], null), user(3, [result("t1")]), says(5, "m2", [text("Found it.")], null), user(60, "thanks"),
    says(62, "m3", [text("Cut off mid")], "max_tokens"), says(63, "m4", [text("sentence, carrying on.")], null));
  assert.deepEqual(shape(ev), ["prompt", "assistant_text", "tool_start Read t1.js", "tool_end Read t1.js", "assistant_text final", "turn_end", "prompt", "assistant_text", "assistant_text final", "turn_end"]);
});

test("only what the user typed is a prompt", () => {
  const reminder = "<system-reminder>\nBe careful.\n</system-reminder>";
  const ev = parse(
    user(0, "fix the bug"),
    says(2, "m1", [text("Done.")], "end_turn"),
    user(10, "<command-name>/model</command-name>\n<command-message>model</command-message>"),          // a local command...
    user(10, "<local-command-stdout>Set model to something</local-command-stdout>"),                     // ...and its output
    user(11, "<local-command-caveat>Caveat: the messages below were generated by local commands</local-command-caveat>", { isMeta: true }),
    user(12, reminder),                                                                                    // injected, nothing typed
    user(13, "This session is being continued from a previous conversation...", { isCompactSummary: true, isVisibleInTranscriptOnly: true }),
    user(20, [text(reminder), text("now add a test")]),                                                    // typed, with a reminder riding along
    says(22, "m2", [text("Added.")], "end_turn"),
    user(30, [{ type: "image", source: { type: "base64", data: "AAAA" } }, text("what is this?")]),        // one prompt, not two
    says(32, "m3", [text("A cat.")], "end_turn"),
    user(40, "<command-message>review</command-message>\n<command-name>/review</command-name>"),          // a slash command the agent acts on
    user(40, [text("Review the current diff.")], { isMeta: true }),
    says(43, "m4", [text("Looks good.")], "end_turn"),
    user(50, "another agent's message", { origin: { kind: "peer" } }),
    says(52, "m5", [text("Noted.")], "end_turn"),
  );
  assert.deepEqual(shape(ev), [
    "prompt", "assistant_text final", "turn_end",
    "compact",
    "prompt", "assistant_text final", "turn_end",
    "prompt", "assistant_text final", "turn_end",
    "prompt command", "assistant_text final", "turn_end",
    "prompt agent", "assistant_text final", "turn_end",
  ]);
});

test("a message typed while the agent was busy is a prompt, delivered mid-turn; reminders and task notices are not", () => {
  const queued = (sec, attachment) => at(sec, { type: "attachment", attachment: { type: "queued_command", ...attachment } });
  const ev = parse(
    user(0, "start"), says(2, "m1", [use("t1")]), user(3, [result("t1")]),
    queued(3, { commandMode: "prompt", prompt: "also check the tests", origin: { kind: "human" } }),
    queued(3, { prompt: "<system-reminder>todo</system-reminder>", isMeta: true, origin: { kind: "unclassified" } }),
    queued(3, { commandMode: "task-notification", prompt: "<task-notification>done</task-notification>", origin: { kind: "task-notification" } }),
    at(3, { type: "attachment", attachment: { type: "todo_reminder" } }),
    says(5, "m2", [text("Will do.")], "end_turn"),
  );
  assert.deepEqual(shape(ev), ["prompt", "tool_start Read t1.js", "tool_end Read t1.js", "prompt queued", "assistant_text final", "turn_end"]);
});

test("results are matched to their calls by id, whatever order they come back in", () => {
  const ev = parse(
    user(0, "go"),
    says(2, "m1", [use("a")]), says(2.2, "m1", [use("b")]), says(2.4, "m1", [use("c", "Bash", { command: "make" })]),
    user(3, [result("c", "boom", { is_error: true })]), user(3.1, [result("a")]), user(3.2, [result("zzz")]), user(3.3, [result("b")]), user(3.4, [result("b")]),
  );
  assert.deepEqual(shape(ev), ["prompt", "tool_start Read a.js", "tool_start Read b.js", "tool_start Bash make", "tool_end Bash make", "tool_end Read a.js", "tool_end Read b.js"],
    "a result with no call in the file, and a second result for one call, are dropped");
  const starts = ev.filter(e => e.type === "tool_start"), ends = ev.filter(e => e.type === "tool_end");
  assert.deepEqual(ends.map(e => e.id), [starts[2].id, starts[0].id, starts[1].id]);
  assert.deepEqual(ends.map(e => e.ok), [false, true, true]);
  assert.equal(new Set(starts.map(e => e.reply)).size, 1, "calls made in one reply say so");
  assert.equal(starts[1].t, starts[0].t, "and start together");
});

test("a call that is never answered is closed when the agent or the user moves on", () => {
  const moved = parse(user(0, "go"), says(2, "m1", [use("a")]), says(2.1, "m1", [use("b")]), user(3, [result("b")]), says(9, "m2", [use("c")]), user(10, [result("c")]));
  assert.deepEqual(shape(moved), ["prompt", "tool_start Read a.js", "tool_start Read b.js", "tool_end Read b.js", "tool_end Read a.js cancelled", "tool_start Read c.js", "tool_end Read c.js"]);
  const typed = parse(user(0, "go"), says(2, "m1", [use("a")]), user(30, "never mind, do this instead"));
  assert.deepEqual(shape(typed), ["prompt", "tool_start Read a.js", "tool_end Read a.js cancelled", "prompt"]);
  const cut = parse(user(0, "go"), says(2, "m1", [use("a")]));
  assert.deepEqual(shape(cut), ["prompt", "tool_start Read a.js"], "a file that stops mid-call is left as it is");
});

test("an interruption ends the turn, and a call the user refused is not a failure", () => {
  const no = "The user doesn't want to proceed with this tool use. The tool use was rejected.";
  const ev = parse(
    user(0, "clean up"), says(2, "m1", [use("a", "Bash", { command: "rm -rf build" })]),
    user(9, [result("a", no, { is_error: true })]), user(9, [text("[Request interrupted by user for tool use]")]),
    user(20, "just list it"), says(22, "m2", [use("b", "Bash", { command: "ls build" })]), user(23, [text("[Request interrupted by user]")]),
  );
  assert.deepEqual(shape(ev), [
    "prompt", "tool_start Bash rm -rf build", "tool_end Bash rm -rf build rejected", "turn_end interrupted",
    "prompt", "tool_start Bash ls build", "tool_end Bash ls build cancelled", "turn_end interrupted",
  ]);
});

test("a call the user had to approve is shown as a wait, then the call", () => {
  const ev = parse(
    user(0, "deploy"), says(2, "m1", [use("a", "Bash", { command: "npm publish" })]),
    user(32, [result("a")], { permissionDecision: { decision: "accept", source: "user_temporary", grantScope: "once" } }),
    says(34, "m2", [use("b", "Bash", { command: "git push" })]),
    user(35, [result("b")], { permissionDecision: { decision: "accept", source: "config", reasonType: "rule" } }),
    says(37, "m3", [use("c", "Bash", { command: "rm -rf /" })]),
    user(50, [result("c", "The user doesn't want to proceed with this tool use.", { is_error: true })], { toolDenialKind: "user-rejected" }),
  );
  assert.deepEqual(shape(ev), [
    "prompt", "waiting Bash npm publish", "tool_start Bash npm publish", "tool_end Bash npm publish",
    "tool_start Bash git push", "tool_end Bash git push",
    "waiting Bash rm -rf /", "tool_end Bash rm -rf / rejected",
  ]);
  assert.equal(ev[3].t - ev[2].t, restGap(30000), "the wait is the user's time");
});

test("API errors, compactions and turn-ending tools are picked up", () => {
  const ev = parse(
    user(0, "go"), says(2, "m1", [use("a")]), user(3, [result("a")]),
    at(4, { type: "system", subtype: "api_error", retryAttempt: 1, maxRetries: 10 }),     // a retry, not the end of the turn
    at(9, { type: "assistant", isApiErrorMessage: true, error: "rate_limit", apiErrorStatus: 429, message: { id: "e1", model: "<synthetic>", content: [text("API Error")], stop_reason: "stop_sequence" } }),
    user(60, "try again"),
    at(61, { type: "system", subtype: "compact_boundary", compactMetadata: { trigger: "auto", preTokens: 180000, postTokens: 20000 } }),
    user(61, "Summary of the conversation so far...", { isCompactSummary: true }),
    says(63, "m2", [use("b", "SubagentHandback", { message: "report" })]), user(64, [result("b")], { toolEndsTurn: true }),
  );
  assert.deepEqual(shape(ev), ["prompt", "tool_start Read a.js", "tool_end Read a.js", "error rate_limit", "prompt", "compact", "tool_start SubagentHandback", "tool_end SubagentHandback", "turn_end"]);
  assert.equal(ev.find(e => e.type === "compact").contextUsed, 0.1, "what was kept after compacting");
});

test("a shell command is judged whole, and a test run by what it printed", () => {
  const script = "cat > notes.md <<'EOF'\n" + "A long note about nothing in particular.\n".repeat(8) + "EOF\nnpm test 2>&1 | tail -5";
  const bash = (id, command) => use(id, "Bash", { command });
  const ev = parse(
    says(0, "m1", [bash("a", script)]), user(2, [result("a", "# tests 12\n# pass 10\n# fail 2")]),
    says(4, "m2", [bash("b", "npm test | tail -3")]), user(6, [result("b", "Tests: 12 passed, 12 total")]),
    says(8, "m3", [bash("c", "grep -c 'not ok' report.tap; echo 3 failed")]), user(9, [result("c", "not ok\n3 failed")]),
    says(11, "m4", [bash("d", "node --test")]), user(12, [result("d", [text("\u2716 adds numbers (1.2ms)"), text("\u2139 fail 1")], { is_error: true })]),
  );
  const ends = ev.filter(e => e.type === "tool_end");
  assert.ok(script.length > 200 && ends[0].target.length === 200, "the target is only the start of the command");
  assert.deepEqual(ev.filter(e => e.type === "tool_start").map(e => e.kind), ["test", "test", "run", "test"], "the kind comes from all of it");
  assert.deepEqual(ends.map(e => [e.kind, e.ok]), [["test", false], ["test", true], ["run", true], ["test", false]],
    "tests that failed behind a pipe failed; a command that is not a test run is not judged by its output");
  assert.equal(ev.find(e => e.tool === "Read"), undefined);
});

test("a search is named by what it searches for", () => {
  const ev = parse(says(0, "m1", [use("g", "Grep", { pattern: "applyDiscount", path: "src", output_mode: "content" })]));
  assert.equal(ev[1].target, "applyDiscount");
});

test("what was shipped is known from the command and from what it printed", () => {
  const bash = (id, command) => use(id, "Bash", { command });
  const ev = parse(
    says(0, "m1", [bash("a", "git add . && git commit -m 'Fix the till'")]), user(1, [result("a", "[main 1a2b3c4] Fix the till")]),
    says(2, "m2", [bash("b", "git push")]), user(3, [result("b", "Everything up-to-date")]),
    says(4, "m3", [bash("c", "gh pr create --fill")]), user(5, [result("c", "https://example.test/pull/1")]),
  );
  assert.deepEqual(ev.filter(e => e.type === "tool_end").map(e => e.ships ?? ""), ["commit", "", "pr"]);
});

test("a chat is called what it was last renamed to, whatever else the end of its transcript says", () => {
  const named = customTitle => JSON.stringify({ type: "custom-title", customTitle, sessionId: "s" });
  const quoted = JSON.stringify({ type: "user", message: { role: "user", content: named("Not a name") } });
  assert.equal(chatTitle([named("New shop"), named(" Till repairs "), quoted].join("\n")), "Till repairs");
  assert.equal(chatTitle(named("Cut off").slice(9) + "\n" + named("Whole") + "\n" + named("Half").slice(0, -9)), "Whole");
  for (const nothing of ["", quoted, named(""), named(7), '{"type":"custom-title"}']) assert.equal(chatTitle(nothing), "", nothing);
});

test("a replay knows what a turn ended with asking, and waits at the app's cards", () => {
  const BOX = "mcp__ccd_turn__wrap_up", said = (t, id, text) => says(t, id, [{ type: "text", text }], { stop_reason: "end_turn" });
  const ends = (...lines) => parse(user(0, "Go on"), ...lines).filter(e => e.type === "turn_end").map(e => e.question ?? "");
  assert.deepEqual(ends(says(1, "m1", [use("w", BOX, { recap: "It works.", ask: "Commit this work?" })]), user(2, [result("w", "Shown.")]), said(3, "m2", "All done.")), ["Commit this work?"]);
  assert.deepEqual(ends(says(1, "m1", [use("w", BOX, { ask: "Commit this work?" })]), user(2, [result("w", "Not shown: no.")]), said(3, "m2", "All done.")), [""]);
  assert.deepEqual(ends(said(1, "m1", "Done.\n\nShall I push it?"), user(5, "Yes"), said(6, "m2", "Pushed.")), ["Shall I push it?", ""]);
  const ev = parse(user(0, "Go on"), says(1, "m1", [use("c", "mcp__computer-use__request_access", { apps: ["Notes"] })]), user(200, [result("c", "Allowed")]));
  assert.deepEqual(ev.filter(e => e.type === "waiting").map(e => e.card), ["app"]);
});

test("a command that went on in the background has neither passed nor failed", () => {
  const [end] = parse(user(0, "Go on"), says(1, "m1", [use("t", "Bash", { command: "npm test" })]), at(2, { ...JSON.parse(user(2, [result("t", "Command running in background with ID: b1")])), toolUseResult: { backgroundTaskId: "b1" } })).filter(e => e.type === "tool_end");
  assert.deepEqual([end.later, end.ok, end.ships, end.blame], [true, true, undefined, undefined]);
});

test("a failure says what it failed at", () => {
  const blame = (command, said) => parse(user(0, "Go on"), says(1, "m1", [use("t", "Bash", { command })]), user(2, [{ ...result("t", said), is_error: true }])).find(e => e.type === "tool_end").blame;
  assert.deepEqual([blame("npm test && git push", "# pass 5\n# fail 0\n ! [rejected] x -> x"), blame("npm test && git push", "# fail 2"), blame("ls nowhere", "No such file")], ["push", "tests", ""]);
});

test("word from the background starts a turn that nobody asked for, and leaves an open question open", () => {
  const news = t => user(t, "<task-notification>\n<status>completed</status>\n</task-notification>"), said = (t, id, words) => says(t, id, [text(words)], "end_turn");
  const ev = parse(user(0, "Go on"), said(1, "m1", "Done.\n\nShall I push it?"), news(5), said(6, "m2", "The build is through."), user(9, "Yes"), said(10, "m3", "Pushed."));
  assert.deepEqual(ev.filter(e => e.type === "prompt").map(e => e.from ?? ""), ["", "task", ""]);
  assert.deepEqual(ev.filter(e => e.type === "turn_end").map(e => e.question ?? ""), ["Shall I push it?", "Shall I push it?", ""]);
});
