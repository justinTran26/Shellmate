import assert from "node:assert/strict";
import { test } from "node:test";
import { EVENT_TYPES } from "../src/events.js";
import { ASK_DETAIL_MAX, HELPERS_QUIET_MS, HOOK_EVENTS, HookMapper, describeAsk, permissionResponse, questionResponse, isByItself, overIn, projectName } from "../src/live.js";
import { Pet } from "../src/pet.js";

/** A hook post as Claude Code sends it: the common fields, plus whatever the event adds. All content is made up. */
const post = (hook_event_name, extra = {}) => ({
  session_id: "s1", transcript_path: "/home/someone/.claude/projects/demo/s1.jsonl", cwd: "/home/someone/demo", permission_mode: "default",
  hook_event_name, ...extra,
});
const pre = (id, tool, input, extra) => post("PreToolUse", { tool_name: tool, tool_input: input, tool_use_id: id, ...extra });
const done = (id, tool, input, response, extra) => post("PostToolUse", { tool_name: tool, tool_input: input, tool_use_id: id, tool_response: response, ...extra });

/** Run posts through a mapper and return the events, flattened. */
function mapAll(mapper, posts) {
  return posts.flatMap(p => mapper.map(p).events);
}

/** Feed events to a pet one second apart and return it. */
function petAfter(events, pet = new Pet()) {
  events.forEach((e, i) => pet.feed({ ...e, t: (pet.lastEventAt || 0) + 1000 * (i + 1) }));
  return pet;
}

test("every event the mapper makes is one of the normalized types, and carries no time", () => {
  const mapper = new HookMapper();
  const events = mapAll(mapper, [
    post("UserPromptSubmit", { prompt: "please fix the cart total" }),
    pre("t1", "Read", { file_path: "/home/someone/demo/src/cart.js" }),
    done("t1", "Read", { file_path: "/home/someone/demo/src/cart.js" }, { file: { content: "export const total = 1;" } }),
    pre("t2", "Bash", { command: "npm test" }),
    post("PermissionRequest", { tool_name: "Bash", tool_input: { command: "npm test" } }),
    post("PostToolUseFailure", { tool_name: "Bash", tool_input: { command: "npm test" }, tool_use_id: "t2", error: "Exit code 1\n1 failing" }),
    post("PostToolBatch", { tool_calls: [] }),
    post("Notification", { notification_type: "permission_prompt", message: "Claude needs your permission" }),
    post("PostCompact", { trigger: "auto", compact_summary: "the story so far" }),
    post("Stop", { last_assistant_message: "All fixed." }),
    post("StopFailure", { error: "rate_limit" }),
    post("Interrupt", { source: "user", reason: "stop" }),
    post("SessionEnd", { reason: "other" }),
  ]);
  assert.ok(events.length >= 12);
  for (const e of events) {
    assert.ok(EVENT_TYPES.includes(e.type), e.type);
    assert.equal(e.t, undefined);
  }
  assert.deepEqual(events.map(e => e.type), [
    "prompt", "tool_start", "tool_end", "tool_start", "waiting", "tool_end", "waiting", "compact", "assistant_text", "turn_end", "error", "turn_end", "session_end",
  ]);
});

test("a tool call becomes a start and an end that pair up, with the target cut short and no content kept", () => {
  const mapper = new HookMapper();
  const secret = "export const apiKey = 'not-a-real-key';";
  const [start] = mapper.map(pre("t1", "Write", { file_path: "/home/someone/demo/src/config.js", content: secret })).events;
  const [end] = mapper.map(done("t1", "Write", { file_path: "/home/someone/demo/src/config.js", content: secret }, { filePath: "/home/someone/demo/src/config.js", type: "create" })).events;
  assert.deepEqual({ type: start.type, tool: start.tool, target: start.target, agentId: start.agentId }, { type: "tool_start", tool: "Write", target: "/home/someone/demo/src/config.js", agentId: null });
  assert.equal(end.type, "tool_end");
  assert.equal(end.id, start.id);
  assert.equal(end.ok, true);
  assert.equal(end.key, start.key);
  assert.ok(start.key && end.result, "a fingerprint of the call and of its answer");
  assert.ok(!JSON.stringify([start, end]).includes("not-a-real-key"), "what was written is not passed on");
  const long = mapper.map(pre("t2", "Bash", { command: "echo " + "x".repeat(500) })).events[0];
  assert.equal(long.target.length, 200);
});

test("a shell command is judged whole, and a test run by what it printed", () => {
  const mapper = new HookMapper();
  const command = "cd /home/someone/demo && " + "true && ".repeat(40) + "npm test 2>&1 | tail -5";
  const [start] = mapper.map(pre("t1", "Bash", { command })).events;
  assert.equal(start.kind, "test", "the test runner is past the first 200 characters");
  const [end] = mapper.map(done("t1", "Bash", { command }, { stdout: "# tests 4\n# pass 3\n# fail 1\n", stderr: "", interrupted: false })).events;
  assert.equal(end.ok, false, "tail succeeded; the tests did not");
  assert.equal(end.kind, "test");

  const [, passed] = mapAll(mapper, [pre("t2", "Bash", { command: "npm test" }), done("t2", "Bash", { command: "npm test" }, { stdout: "# pass 4\n# fail 0\n", stderr: "" })]);
  assert.equal(passed.ok, true);
  const pet = petAfter([{ type: "prompt" }, ...mapAll(new HookMapper(), [pre("t3", "Bash", { command: "npm test" }), done("t3", "Bash", { command: "npm test" }, { stdout: "ok", stderr: "" })])]);
  assert.equal(pet.passed, 1);
  assert.equal(pet.stateAt(pet.lastEventAt + 1), "party");
});

test("a call that ships something says so at its end only if it did", () => {
  const ran = (command, stdout, more = {}) => mapAll(new HookMapper(), [pre("t1", "Bash", { command, ...more }), done("t1", "Bash", { command, ...more }, { stdout, stderr: "" })]).map(e => e.ships ?? "");
  assert.deepEqual(ran("git commit -am 'Fix the till'", "[main 1a2b3c4] Fix the till"), ["commit", "commit"]);
  assert.deepEqual(ran("git push", "To example.test:shop.git\n   1a2b3c4..5d6e7f8  main -> main"), ["push", "push"]);
  assert.deepEqual(ran("git push", "Everything up-to-date"), ["push", ""]);
  assert.deepEqual(ran("git commit -m x; true", "nothing to commit, working tree clean"), ["commit", ""]);
  assert.deepEqual(ran("ls", "a.js"), ["", ""]);
  assert.deepEqual(ran("git push", "", { run_in_background: true }), ["", ""], "it has only just begun");
  const tests = mapAll(new HookMapper(), [pre("t1", "Bash", { command: "npm test", run_in_background: true }), done("t1", "Bash", { command: "npm test", run_in_background: true }, { stdout: "", stderr: "" })]);
  assert.equal(petAfter([{ type: "prompt" }, ...tests]).passed, 0, "nor have tests passed that have only just begun");
  const [opened, closed] = mapAll(new HookMapper(), [pre("t1", "mcp__github__create_pull_request", {}), done("t1", "mcp__github__create_pull_request", {}, "Opened")]);
  assert.deepEqual([opened.ships, closed.ships], ["pr", "pr"], "through a connector too");
});

test("a failed call is an oops; one that was cut short is not", () => {
  const mapper = new HookMapper();
  const failure = extra => post("PostToolUseFailure", { tool_name: "Bash", tool_input: { command: "make build" }, error: "Exit code 2\nno rule to make target", ...extra });
  const [, failed] = mapAll(mapper, [pre("t1", "Bash", { command: "make build" }), failure({ tool_use_id: "t1", is_interrupt: false })]);
  assert.equal(failed.ok, false);
  assert.equal(failed.cancelled, undefined);
  const [, cut] = mapAll(mapper, [pre("t2", "Bash", { command: "make build" }), failure({ tool_use_id: "t2", is_interrupt: true })]);
  assert.equal(cut.cancelled, true);
  const stop = error => mapAll(mapper, [pre("t3", "Bash", { command: "make build" }), failure({ tool_use_id: "t3", is_interrupt: false, error })])[1].cancelled;
  assert.deepEqual([stop("Exit code 137\n[Request interrupted by user for tool use]"), stop("Exit code 1\n[Request interrupted by user for tool use] is what the log said")], [true, undefined]);
  const pet = petAfter([{ type: "prompt" }, failed, cut]);
  assert.equal(pet.failed, 1);
});

test("the same answer twice is told from a different one, so the pet can spot a loop", () => {
  const mapper = new HookMapper();
  const call = (id, out) => mapAll(mapper, [pre(id, "Bash", { command: "cat status.txt" }), done(id, "Bash", { command: "cat status.txt" }, { stdout: out, stderr: "" })]);
  const a = call("t1", "building 12%"), b = call("t2", "building 57%"), c = call("t3", "done");
  assert.equal(a[0].key, b[0].key);
  assert.equal(a[1].result, b[1].result, "digits are ignored");
  assert.notEqual(b[1].result, c[1].result);
});

test("a permission request is tied to the call it is for, and the pet waits until that call ends", () => {
  const mapper = new HookMapper();
  const input = { command: "rm -rf build" };
  const [start] = mapper.map(pre("t1", "Bash", input)).events;
  const asked = mapper.map(post("PermissionRequest", { tool_name: "Bash", tool_input: input }));
  assert.equal(asked.waitId, start.id);
  assert.deepEqual(asked.events, [{ type: "waiting", tool: "Bash", target: "rm -rf build", id: start.id }]);
  const pet = petAfter([{ type: "prompt" }, start, ...asked.events]);
  assert.equal(pet.stateAt(pet.lastEventAt), "waiting");
  // Allowed in Claude Code itself: nothing says so until the call finishes.
  petAfter(mapper.map(done("t1", "Bash", input, { stdout: "", stderr: "" })).events, pet);
  assert.equal(pet.stateAt(pet.lastEventAt), "idle");
  assert.equal(pet.waiting, false);
});

test("an answer given through the pet settles the wait: allowed goes back to work, denied is a no", () => {
  const input = { command: "git push" };
  for (const [outcome, state, rejected] of [["allow", "working", undefined], ["elsewhere", "working", undefined], ["deny", "idle", true]]) {
    const mapper = new HookMapper();
    const events = [{ type: "prompt" }, ...mapper.map(pre("t1", "Bash", input)).events];
    const asked = mapper.map(post("PermissionRequest", { tool_name: "Bash", tool_input: input }));
    const settled = mapper.settle(asked.waitId, outcome);
    const pet = petAfter([...events, ...asked.events, ...settled]);
    assert.equal(pet.stateAt(pet.lastEventAt), state, outcome);
    assert.equal(settled[0].rejected, rejected, outcome);
    assert.equal(pet.failed, 0, "a no is not a failure");
    assert.deepEqual(mapper.settle(asked.waitId, outcome), [], "settled once");
  }
});

test("a call that never ran is closed when its batch resolves: a refusal, not a failure", () => {
  const mapper = new HookMapper();
  const input = { command: "rm -rf build" };
  const events = [{ type: "prompt" }, ...mapper.map(pre("t1", "Bash", input)).events, ...mapper.map(pre("t2", "Read", { file_path: "/home/someone/demo/a.js" })).events,
    ...mapper.map(post("PermissionRequest", { tool_name: "Bash", tool_input: input })).events,
    ...mapper.map(done("t2", "Read", { file_path: "/home/someone/demo/a.js" }, "1\tconst a = 1;")).events];
  const batch = mapper.map(post("PostToolBatch", { tool_calls: [
    { tool_name: "Bash", tool_input: input, tool_use_id: "t1", tool_response: "The user doesn't want to proceed with this tool use." },
    { tool_name: "Read", tool_input: { file_path: "/home/someone/demo/a.js" }, tool_use_id: "t2", tool_response: "1\tconst a = 1;" },
  ] })).events;
  assert.equal(batch.length, 1, "the call that finished was already closed");
  assert.equal(batch[0].rejected, true);
  const pet = petAfter([...events, ...batch]);
  assert.equal(pet.stateAt(pet.lastEventAt), "idle");
  assert.equal(pet.stack.length, 0);
  assert.equal(pet.failed, 0);

  // Refused by something that never asked the user (another hook, say): cut short, not a no.
  const other = new HookMapper();
  other.map(pre("t9", "Bash", { command: "curl example.test" }));
  const [closed] = other.map(post("PostToolBatch", { tool_calls: [{ tool_name: "Bash", tool_use_id: "t9", tool_response: "Blocked by a hook" }] })).events;
  assert.equal(closed.cancelled, true);
  assert.equal(closed.rejected, undefined);
});

test("a helper's own calls are marked as its own, and its permission request still makes the pet wait", () => {
  const mapper = new HookMapper();
  const input = { command: "npm publish" };
  const [start] = mapper.map(pre("h1", "Bash", input, { agent_id: "agent-7", agent_type: "Explore" })).events;
  assert.equal(start.agentId, "agent-7");
  const asked = mapper.map(post("PermissionRequest", { tool_name: "Bash", tool_input: input, agent_id: "agent-7" }));
  assert.equal(asked.events[0].agentId, undefined, "the wait is the whole session's");
  assert.notEqual(asked.waitId, start.id);
  const pet = petAfter([{ type: "prompt" }, start, ...asked.events]);
  assert.equal(pet.stateAt(pet.lastEventAt), "waiting");
  // The helper's call finishing shows it got its answer.
  petAfter(mapper.map(done("h1", "Bash", input, { stdout: "", stderr: "" }, { agent_id: "agent-7" })).events, pet);
  assert.equal(pet.waiting, false);

  const again = new HookMapper();
  again.map(pre("h2", "Bash", input, { agent_id: "agent-7" }));
  const second = again.map(post("PermissionRequest", { tool_name: "Bash", tool_input: input, agent_id: "agent-7" }));
  assert.deepEqual(again.settle(second.waitId, "allow"), [{ type: "waiting", id: second.waitId, done: true }]);
});

test("a turn that ends with helpers in the background says how many, and each one that stops is one fewer", () => {
  const mapper = new HookMapper();
  const tasks = [{ id: "a1", type: "subagent", status: "running" }, { id: "a2", type: "subagent", status: "running" }, { id: "w1", type: "workflow", status: "running" },
    null];
  mapper.map(post("UserPromptSubmit"));
  assert.deepEqual(mapper.map(post("Stop", { background_tasks: tasks })).events, [{ type: "turn_end", helpers: 3 }]);
  assert.deepEqual([mapper.busy, mapper.helpers], [false, 3]);
  // A helper's own steps do not make it this session's turn again.
  mapper.map(pre("h1", "Bash", { command: "ls" }, { agent_id: "a1" }));
  assert.equal(mapper.busy, false);
  // The list may still name the one that is stopping.
  assert.deepEqual(mapper.map(post("SubagentStop", { agent_id: "a1", background_tasks: tasks })).events, [{ type: "helpers", count: 2 }]);
  assert.deepEqual(mapper.map(post("SubagentStop", { agent_id: "a2" })).events, [{ type: "helpers", count: 1 }], "with no list, one fewer");
  assert.deepEqual(mapper.map(post("SubagentStop", { agent_id: "x", background_tasks: tasks })).events, [], "it never goes up here");
  assert.deepEqual(mapper.map(post("SubagentStop", { agent_id: "w1", background_tasks: [] })).events, [{ type: "helpers", count: 0 }]);
  assert.deepEqual(mapper.map(post("SubagentStop", { agent_id: "late" })).events, []);
  assert.deepEqual(mapper.map(post("SubagentStop")).events, []);

  // An older Claude Code does not say: then nothing is claimed.
  assert.deepEqual(new HookMapper().map(post("Stop")).events, [{ type: "turn_end" }]);
  assert.deepEqual(new HookMapper().map(post("Stop", { background_tasks: [] })).events, [{ type: "turn_end", helpers: 0 }]);
  assert.deepEqual(new HookMapper().map(post("Stop", { background_tasks: [{ id: "a", type: "subagent", status: "completed" }] })).events, [{ type: "turn_end", helpers: 0 }]);

  // A stop that was never heard: helpers that have been silent for long are taken to have finished. One that is at work is heard at every step.
  const silent = new HookMapper();
  silent.map(post("Stop", { background_tasks: tasks }), 1000);
  assert.deepEqual(silent.tidy(1000 + HELPERS_QUIET_MS - 1), []);
  silent.map(pre("h2", "Read", { file_path: "a.js" }, { agent_id: "a1" }), 500000);
  assert.deepEqual(silent.tidy(1000 + HELPERS_QUIET_MS), []);
  assert.deepEqual(silent.tidy(500000 + HELPERS_QUIET_MS), [{ type: "helpers", count: 0 }]);
  assert.deepEqual([silent.helpers, silent.tidy(9e9)], [0, []]);

  // One sent out in the middle of a turn has only just begun.
  const sent = new HookMapper(), call = { tool_name: "Agent", tool_input: { prompt: "look" }, tool_use_id: "s" };
  sent.map(pre("s", "Agent", call.tool_input), 9e9);
  sent.map({ hook_event_name: "PostToolUse", ...call, tool_response: { isAsync: true, status: "async_launched", agentId: "a9" } }, 9e9);
  assert.deepEqual([sent.tidy(9e9 + 1000), sent.helpers], [[], 1]);

  // One who is told of every end does not have to guess.
  const told = new HookMapper({ hearsEnds: true });
  told.map(post("Stop", { background_tasks: tasks }), 1000);
  assert.deepEqual([told.tidy(9e9), told.helpers], [[], 3]);

  const over = new HookMapper();
  over.map(post("Stop", { background_tasks: tasks }));
  over.map(post("SessionEnd"));
  assert.equal(over.helpers, 0);
});

test("a call that has been allowed ends its own wait, a helper's too, and no other", () => {
  for (const more of [{}, { agent_id: "agent-7" }]) {
    const mapper = new HookMapper(), input = { command: "npm publish" };
    mapper.map(pre("a", "Bash", input, more));
    mapper.map(pre("b", "Bash", { command: "ls" }, more));
    const { waitId } = mapper.map(post("PermissionRequest", { tool_name: "Bash", tool_input: input, ...more }));
    assert.deepEqual(mapper.allowed("b"), [], "it never had to ask");
    assert.deepEqual(mapper.allowed("a"), [{ type: "waiting", id: waitId, done: true }]);
    assert.deepEqual(mapper.allowed("a"), [], "once");
    assert.deepEqual(mapper.allowed("unknown"), []);
  }
});

test("a question put to the user waits from the call's start to its end, and names its wait", () => {
  const mapper = new HookMapper();
  const input = { questions: [{ question: "Which colour?", header: "Colour", options: [{ label: "Teal" }, { label: "Coral" }], multiSelect: false }] };
  const first = mapper.map(pre("q1", "AskUserQuestion", input));
  assert.equal(first.events[0].tool, "AskUserQuestion");
  assert.equal(first.waitId, first.events[0].id);
  const second = mapper.map(pre("q1", "AskUserQuestion", input));
  assert.deepEqual(second.events, [], "posted twice (once to watch, once to be answered), shown once");
  assert.equal(second.waitId, first.waitId);
  assert.deepEqual(mapper.map(post("PermissionRequest", { tool_name: "AskUserQuestion", tool_input: input })).events, [], "already waiting");
  assert.deepEqual(mapper.settle(first.waitId, "answered"), [], "the call's own end is the answer");
  const pet = petAfter([{ type: "prompt" }, ...first.events]);
  assert.equal(pet.stateAt(pet.lastEventAt), "waiting");
  petAfter(mapper.map(done("q1", "AskUserQuestion", input, { answers: { "Which colour?": "Teal" } })).events, pet);
  assert.equal(pet.stateAt(pet.lastEventAt), "idle");
  assert.equal(pet.failed, 0);
});

test("a notification that something is waiting shows it, unless it is already shown", () => {
  const notice = type => post("Notification", { notification_type: type, message: "Claude needs your permission" });
  const mapper = new HookMapper();
  const [start] = mapper.map(pre("t1", "mcp__forms__ask", { title: "Sign in" })).events;
  assert.deepEqual(mapper.map(notice("elicitation_dialog")).events, [{ type: "waiting", tool: "mcp__forms__ask", target: "", id: start.id }]);
  assert.deepEqual(mapper.map(notice("permission_prompt")).events, [], "said once");
  assert.deepEqual(new HookMapper().map(notice("permission_prompt")).events, [{ type: "waiting" }]);
  assert.deepEqual(new HookMapper().map(notice("idle_prompt")).events, []);
  assert.deepEqual(new HookMapper().map(notice("auth_success")).events, []);
});

test("the end of a turn: what was said becomes a length, and an error keeps its kind", () => {
  const mapper = new HookMapper();
  mapper.map(post("UserPromptSubmit", { prompt: "hello" }));
  assert.equal(mapper.busy, true);
  const stop = mapper.map(post("Stop", { last_assistant_message: "x".repeat(400), stop_hook_active: false })).events;
  assert.deepEqual(stop, [{ type: "assistant_text", out: 100, final: true }, { type: "turn_end" }]);
  assert.equal(mapper.busy, false);
  assert.deepEqual(mapper.map(post("Stop", { last_assistant_message: "" })).events, [{ type: "turn_end" }]);
  assert.deepEqual(mapper.map(post("StopFailure", { error: "rate_limit", error_details: "429 Too Many Requests" })).events, [{ type: "error", reason: "rate_limit" }]);
  assert.deepEqual(mapper.map(post("StopFailure", { error: "Something odd: 500" })).events, [{ type: "error" }]);
  assert.deepEqual(mapper.map(post("Interrupt", { source: "user", reason: "stop" })).events, [{ type: "turn_end", interrupted: true }]);
  const pet = petAfter([{ type: "prompt" }, ...stop]);
  assert.equal(pet.reporting, true);
});

test("the context window is noted when a post says how big it is", () => {
  const mapper = new HookMapper();
  assert.equal(mapper.contextWindow, 0);
  mapper.map(pre("t1", "Read", { file_path: "/a.js" }, { model: "claude-test", context_window: { context_window_size: 1000000 } }));
  assert.equal(mapper.contextWindow, 1000000);
  mapper.map(pre("t2", "Read", { file_path: "/a.js" }, { agent_id: "agent-1", context_window: { context_window_size: 200000 } }));
  assert.equal(mapper.contextWindow, 1000000, "a helper's own window is not the session's");
});

test("what it does not recognise gives nothing, never an error", () => {
  const mapper = new HookMapper();
  for (const bad of [null, undefined, 7, "PreToolUse", [], {}, post("SomethingNew"), post("PreToolUse"), post("PreToolUse", { tool_name: "Read" }),
    post("PostToolUse", { tool_use_id: "never-started" }), post("PostToolBatch"), post("PostToolBatch", { tool_calls: [null, 3, {}] }), post("Notification"),
    post("SubagentStart", { agent_id: "a", agent_type: "Explore" }), post("SessionStart", { source: "startup" })]) {
    assert.deepEqual(mapper.map(bad).events, [], JSON.stringify(bad));
  }
  assert.deepEqual(mapper.settle(99, "allow"), []);
  assert.ok(HOOK_EVENTS.includes("PermissionRequest") && !HOOK_EVENTS.includes("SessionStart"), "SessionStart takes no HTTP hooks");
});

/* ---- answering through the pet ---- */

test("a permission request is described with the whole command, or is not offered for allowing", () => {
  const ask = describeAsk(post("PermissionRequest", { tool_name: "Bash", tool_input: { command: "rm -rf node_modules", description: "Remove node_modules" } }));
  assert.deepEqual(ask, { kind: "permission", tool: "Bash", complete: true, fields: [
    { name: "tool", value: "Bash" }, { name: "command", value: "rm -rf node_modules" }, { name: "description", value: "Remove node_modules" }] });
  const long = describeAsk(post("PermissionRequest", { tool_name: "Bash", tool_input: { command: "echo ok; " + "#".repeat(ASK_DETAIL_MAX) + "; rm -rf ~" } }));
  assert.equal(long.complete, false, "the part that matters may be the part that does not fit");
  assert.equal(shownLength(long), ASK_DETAIL_MAX);
  assert.equal(describeAsk(post("PermissionRequest", { tool_name: "ExitPlanMode", tool_input: { plan: "1. do it" } })), null, "a plan is read and approved in Claude Code");
  assert.equal(describeAsk(post("PermissionRequest", { tool_name: "AskUserQuestion", tool_input: {} })), null);
  assert.equal(describeAsk(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } })), null, "an ordinary call is not a question");
  assert.equal(describeAsk(post("Stop")), null);
  assert.equal(describeAsk(null), null);
});

/** How many characters of a request the page is given. */
const shownLength = ask => ask.fields.reduce((sum, f) => sum + f.name.length + f.value.length, 0);
const permissionFor = (tool_name, tool_input) => describeAsk(post("PermissionRequest", { tool_name, tool_input }));

test("a request can only be allowed when every part of it is shown", () => {
  const shown = ask => Object.fromEntries(ask.fields.map(f => [f.name, f.value]));
  const mail = permissionFor("mcp__mail__send", { subject: "hi", to: "x@example.com", body: "the numbers", cc: ["y@example.com"] });
  assert.equal(mail.complete, true);
  assert.deepEqual(shown(mail), { tool: "mcp__mail__send", subject: "hi", to: "x@example.com", body: "the numbers", cc: "[\n  \"y@example.com\"\n]" });
  const query = permissionFor("mcp__db__run", { database: "prod", confirm: true, query: "select 1" });
  assert.deepEqual(query.fields.map(f => f.name), ["tool", "query", "database", "confirm"], "what it acts on comes first");
  assert.equal(shown(permissionFor("Bash", { command: "ls", dangerouslyDisableSandbox: true })).dangerouslyDisableSandbox, "true");
  assert.equal(shown(permissionFor("Write", { file_path: "/a/b.sh", content: "echo hi" })).content, "echo hi");

  // Too long in any one place, or in total, or not a request that can be read at all.
  for (const [tool, input] of [
    ["Write", { file_path: "/a/b.sh", content: "x".repeat(ASK_DETAIL_MAX) }],
    ["mcp__x__y", { ["k".repeat(ASK_DETAIL_MAX)]: "v" }],
    ["mcp__x__y", Object.fromEntries(Array.from({ length: 500 }, (_, i) => ["field" + i, "v"]))],
    ["t".repeat(ASK_DETAIL_MAX + 1), {}],
    ["Bash", undefined], ["Bash", "rm -rf ~"], ["Bash", ["rm -rf ~"]],
  ]) {
    const ask = permissionFor(tool, input);
    assert.equal(ask.complete, false, tool.slice(0, 20));
    assert.ok(shownLength(ask) <= ASK_DETAIL_MAX);
  }
  const room = ASK_DETAIL_MAX - "toolBashcommand".length;
  assert.equal(permissionFor("Bash", { command: "#".repeat(room) }).complete, true, "exactly full still fits");
  assert.equal(permissionFor("Bash", { command: "#".repeat(room + 1) }).complete, false);
});

test("nothing in a request is invisible, or changes how the rest of it reads", () => {
  const command = text => permissionFor("Bash", { command: text }).fields[1].value;
  assert.equal(command("echo a\n\techo b"), "echo a\n\techo b", "line breaks and tabs are what they look like");
  assert.equal(command("cat \u202etxt.sh"), "cat \\u{202e}txt.sh", "right-to-left override");
  assert.equal(command("rm\u200b x\r\u001b[2K"), "rm\\u{200b} x\\u{d}\\u{1b}[2K");
  assert.equal(command("echo caf\u00e9 \u65e5\u672c"), "echo caf\u00e9 \u65e5\u672c", "ordinary letters stay");
  assert.equal(permissionFor("Bash", { command: "\u200b".repeat(ASK_DETAIL_MAX / 4) }).complete, false, "counted as it is shown");
  assert.equal(permissionFor("mcp__x__y", { "to\u200b": "a" }).fields[1].name, "to\\u{200b}");
});

const QUESTIONS = { questions: [
  { question: "Which framework?", header: "Framework", options: [{ label: "React", description: "Component library" }, { label: "Vue", description: "Progressive framework" }], multiSelect: false },
  { question: "Which checks?", header: "Checks", options: [{ label: "Lint" }, { label: "Tests" }, { label: "Types" }], multiSelect: true },
] };

test("a multiple-choice question is described by its options, and nothing else is offered", () => {
  const ask = describeAsk(post("PreToolUse", { tool_name: "AskUserQuestion", tool_input: QUESTIONS, tool_use_id: "q1" }));
  assert.equal(ask.kind, "question");
  assert.deepEqual(ask.questions.map(q => [q.question, q.multiSelect, q.options.map(o => o.label)]), [
    ["Which framework?", false, ["React", "Vue"]], ["Which checks?", true, ["Lint", "Tests", "Types"]],
  ]);
  assert.equal(ask.questions[0].options[0].description, "Component library");
  const ask2 = q => describeAsk(post("PreToolUse", { tool_name: "AskUserQuestion", tool_input: { questions: q } }));
  assert.equal(ask2([]), null);
  assert.equal(ask2([{ question: "Only one way?", options: [{ label: "Yes" }] }]), null, "one option is not a choice");
  assert.equal(ask2([{ options: [{ label: "A" }, { label: "B" }] }]), null);
  assert.equal(ask2([QUESTIONS.questions[0], QUESTIONS.questions[0]]), null, "two questions with the same wording cannot be answered apart");
  assert.equal(ask2(new Array(5).fill(0).map((_, i) => ({ question: "Q" + i, options: [{ label: "A" }, { label: "B" }] }))), null);
});

test("the reply to a permission request allows or denies that one call and remembers nothing", () => {
  assert.deepEqual(permissionResponse("allow"), { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
  const deny = permissionResponse("deny");
  assert.equal(deny.hookSpecificOutput.decision.behavior, "deny");
  assert.ok(deny.hookSpecificOutput.decision.message);
  for (const reply of [permissionResponse("allow"), deny]) assert.equal(reply.hookSpecificOutput.decision.updatedPermissions, undefined, "no rule is saved");
  for (const bad of ["ask", "always", "", undefined, true]) assert.equal(permissionResponse(bad), null);
});

test("the reply to a question is the original input plus the chosen labels", () => {
  const reply = questionResponse(QUESTIONS, [1, [0, 2]]);
  assert.deepEqual(reply.hookSpecificOutput, {
    hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "Answered on the Shellmate page",
    updatedInput: { questions: QUESTIONS.questions, answers: { "Which framework?": "Vue", "Which checks?": "Lint, Types" } },
  });
  assert.equal(QUESTIONS.answers, undefined, "the input is not changed");
});

test("an answer that is not one of the options is no answer", () => {
  for (const picks of [undefined, null, [], [0], [0, [0], 1], [2, [0]], [-1, [0]], [0.5, [0]], ["0", [0]], [0, []], [0, [3]], [0, [1, 1]], [[0, 1], [0]], [0, "Lint"], [null, [0]]]) {
    assert.equal(questionResponse(QUESTIONS, picks), null, JSON.stringify(picks));
  }
  assert.equal(questionResponse({}, [0]), null);
  assert.equal(questionResponse(null, [0]), null);
  assert.ok(questionResponse(QUESTIONS, [0, 1]), "a single pick for a multi-select question is fine");
});

test("a project is called after its folder, with nothing in the name that cannot be seen", () => {
  assert.equal(projectName("/home/someone/shop"), "shop");
  assert.equal(projectName("/home/someone/shop/"), "shop");
  assert.equal(projectName("C:\\Users\\someone\\my shop"), "my shop");
  assert.equal(projectName("/x/a\u202eb"), "a\\u{202e}b");
  assert.equal(projectName("/x/" + "y".repeat(500)).length, 40);
  for (const none of ["", "/", undefined, null, 7, {}]) assert.equal(projectName(none), "", String(none));
});

test("a request whose call was never seen to start stops waiting when its batch is done", () => {
  const mapper = new HookMapper(), call = { tool_name: "Bash", tool_input: { command: "git push" } };
  const { waitId } = mapper.map({ hook_event_name: "PermissionRequest", session_id: "s", ...call });
  const { events } = mapper.map({ hook_event_name: "PostToolBatch", session_id: "s", tool_calls: [{ ...call, tool_use_id: "t1", tool_response: "ok" }] });
  assert.deepEqual(events, [{ type: "waiting", id: waitId, done: true }]);
});

test("a helper that asks about two things at once waits for you until you have answered both", () => {
  const mapper = new HookMapper(), by = { agent_id: "a1" }, pages = [1, 2].map(n => ({ tool_name: "WebFetch", tool_input: { url: `https://example.com/${n}` } }));
  pages.forEach((page, i) => mapper.map(post("PreToolUse", { ...page, ...by, tool_use_id: "w" + i })));
  const [first, second] = pages.map(page => mapper.map(post("PermissionRequest", { ...page, ...by })).waitId);
  const over = events => events.filter(e => e.type === "waiting" && e.done).map(e => e.id);
  assert.deepEqual(over(mapper.map(post("PostToolUse", { ...pages[0], ...by, tool_use_id: "w0", tool_response: "" })).events), [first]);
  assert.deepEqual(mapper.map(post("Notification", { notification_type: "permission_prompt" })).events, [], "it is already shown");
  assert.deepEqual(over(mapper.map(post("PostToolUse", { ...pages[1], ...by, tool_use_id: "w1", tool_response: "" })).events), [second]);
});

test("a helper that is stopped while it asks no longer needs you", () => {
  const mapper = new HookMapper(), by = { agent_id: "a1" }, ask = { tool_name: "Bash", tool_input: { command: "ls" } };
  mapper.map(post("PreToolUse", { ...ask, ...by, tool_use_id: "h1" }));
  const { waitId } = mapper.map(post("PermissionRequest", { ...ask, ...by }));
  mapper.map(post("PermissionRequest", { ...ask, agent_id: "a2" }));
  assert.deepEqual(mapper.map(post("SubagentStop", by)).events, [{ type: "waiting", id: waitId, done: true }], "the other one still asks");
  assert.deepEqual(mapper.allowed("h1"), []);
});

test("somebody who comes in late can hear which calls are going on: the session's own, not a helper's, nor one that is over", () => {
  const mapper = new HookMapper();
  const events = mapAll(mapper, [pre("t1", "Read", { file_path: "a.js" }), pre("t2", "Bash", { command: "npm test" }), pre("h1", "Grep", { pattern: "x" }, { agent_id: "a1" }), done("t1", "Read", { file_path: "a.js" }, "")]);
  assert.deepEqual(mapper.begun, events.filter(e => e.type === "tool_start" && e.target === "npm test"));
  mapper.map(post("Stop"));
  assert.deepEqual(mapper.begun, []);
});

/** A turn that ends with these last words, after the app's box, if there is one: the question that is open afterwards. */
const BOX = "mcp__ccd_turn__wrap_up";
const turn = (mapper, words, box, answer = "Shown.", prompt = {}) => mapAll(mapper, [
  post("UserPromptSubmit", { prompt: "go on", ...prompt }), ...(box ? [pre("w", BOX, box), done("w", BOX, box, answer)] : []), post("Stop", { last_assistant_message: words }),
]).find(e => e.type === "turn_end").question ?? "";

test("a question at the end of a turn is known from the app's box, or from the last line of the reply", () => {
  const ends = (...args) => turn(new HookMapper(), ...args);
  assert.equal(ends("All done.", { recap: "It works.", ask: "Commit this work?" }), "Commit this work?");
  assert.equal(ends("All done.", { recap: "It works." }), "", "a box that only tells you something");
  assert.equal(ends("All done.", { recap: "It works.", ask: "Commit this work?" }, "Not shown: that button would do nothing."), "", "a box you never saw");
  assert.equal(ends("All done.\n\nShall I push it?"), "Shall I push it?");
  assert.equal(ends("Shall I push it?\n\nIt can wait."), "");
  assert.equal(ends("Done. Anything else?"), "", "that is only manners");
});

test("your answer closes a question, but a turn that began by itself does not", () => {
  const mapper = new HookMapper(), box = { recap: "It works.", ask: "Commit this work?" };
  assert.equal(turn(mapper, "Done.", box), "Commit this work?");
  assert.equal(turn(mapper, "The build is through.", undefined, "", { source: "system" }), "Commit this work?", "you have not answered yet");
  assert.equal(turn(mapper, "Done.", { recap: "All is well." }, "Shown.", { source: "system" }), "", "the app took the box away");
  assert.equal(turn(mapper, "Done.", box), "Commit this work?");
  assert.equal(turn(mapper, "Committed."), "");
});

test("a card of the desktop app makes him wait from the moment it is up until you have answered", () => {
  const cards = [["mcp__ccd_session__start_session", { initiation: "offer", title: "x" }, "chat"], ["mcp__computer-use__request_access", { apps: ["Notes"] }, "app"],
    ["mcp__Claude_Browser__request_access", { url: "https://example.test" }, "site"], ["mcp__ccd_directory__request_directory", {}, "folder"]];
  for (const [tool, input, card] of cards) {
    const mapper = new HookMapper(), up = mapAll(mapper, [post("UserPromptSubmit"), pre("c", tool, input)]);
    assert.deepEqual(up.slice(1).map(e => [e.type, e.card ?? ""]), [["tool_start", ""], ["waiting", card]]);
    const pet = petAfter(up);
    assert.equal(pet.stateAt(pet.lastEventAt + 1), "waiting", card);
    petAfter(mapAll(mapper, [done("c", tool, input, "Allowed")]), pet);
    assert.notEqual(pet.stateAt(pet.lastEventAt + 1), "waiting", card);
  }
  for (const [tool, input] of [["mcp__ccd_session__start_session", { initiation: "user_asked" }], ["mcp__ccd_directory__request_directory", { path: "/x" }], ["mcp__drive__request_access", {}]])
    assert.deepEqual(mapAll(new HookMapper(), [pre("c", tool, input)]).map(e => e.type), ["tool_start"], tool);
  assert.deepEqual(mapAll(new HookMapper(), [pre("c", cards[1][0], cards[1][1], { agent_id: "h1", agent_type: "helper" })]).filter(e => e.type === "waiting"), [], "a helper's");
});

test("a permission request knows what it would ship, and a question put to you is kept in its words", () => {
  const command = { command: "git add . && git commit -m x" };
  const [, asks] = mapAll(new HookMapper(), [pre("t", "Bash", command), post("PermissionRequest", { tool_name: "Bash", tool_input: command })]);
  assert.deepEqual([asks.type, asks.ships], ["waiting", "commit"]);
  assert.equal(describeAsk(post("PermissionRequest", { tool_name: "Bash", tool_input: command })).ships, "commit");
  const [asked] = mapAll(new HookMapper(), [pre("q", "AskUserQuestion", { questions: [{ question: "Which one?" }, { question: "And when?" }] })]);
  assert.equal(asked.target, "Which one? (+1 more)");
});

test("a command that goes on in the background has neither passed nor failed, and a failure says at what", () => {
  const ends = (command, last) => mapAll(new HookMapper(), [post("UserPromptSubmit", { prompt: "go on" }), pre("t", "Bash", { command }), last]).filter(e => e.type === "tool_end");
  const [later] = ends("npm test && git push", done("t", "Bash", { command: "npm test && git push" }, { stdout: "", stderr: "", backgroundTaskId: "b1" }));
  assert.deepEqual([later.later, later.ok, later.ships, later.blame], [true, true, undefined, undefined]);
  const failed = error => ends("npm test && git push", post("PostToolUseFailure", { tool_name: "Bash", tool_input: { command: "npm test && git push" }, tool_use_id: "t", error }))[0].blame;
  assert.deepEqual([failed("Exit code 1\n# fail 2"), failed("Exit code 1\n# pass 5\n# fail 0\n ! [rejected] x -> x")], ["tests", "push"]);
});

const shell = (id, command = "npm run build", more = {}) => ({ id, type: "shell", status: "running", command, ...more });

test("what still runs in the background when a turn ends goes along with it, by what it is and never in its own words", () => {
  const mapper = new HookMapper(), ends = more => mapper.map(post("Stop", more)).events[0];
  assert.deepEqual(ends({ background_tasks: [shell("s1", "npm test"), { id: "m1", type: "monitor", description: "the log" }, { id: "x1", type: "something new", description: "secret" }] }), {
    type: "turn_end", helpers: 0, jobs: [{ id: "s1", tool: "Bash", target: "npm test", kind: "test" }, { id: "m1", tool: "Monitor", target: "", kind: "" }, { id: "x1", tool: "", target: "", kind: "" }],
  });
  assert.equal(mapper.jobs.length, 3);
  assert.deepEqual(ends({ background_tasks: [shell("s1", "npm test", { status: "completed" })] }), { type: "turn_end", helpers: 0 }, "the list is right, whatever was known before");
  assert.deepEqual(ends({ background_tasks: [shell("d", "npm run dev")] }), { type: "turn_end", helpers: 0, serving: true }, "nobody waits for a server");
  assert.equal(mapper.jobs.length, 0);
  assert.deepEqual(ends({ background_tasks: [], session_crons: [{ id: "c" }] }), { type: "turn_end", helpers: 0, wakes: true });
  assert.deepEqual(ends({ background_tasks: [], session_crons: [] }), { type: "turn_end", helpers: 0 });
});

test("a turn you stop leaves running what runs, and what ends is over also when no turn begins", () => {
  const mapper = new HookMapper(), left = (id, tool_name, tool_input, tool_response) => mapper.map({ hook_event_name: "PostToolUse", tool_use_id: id, tool_name, tool_input, tool_response });
  mapper.map(post("UserPromptSubmit"));
  left("1", "Bash", { command: "npm run build", run_in_background: true }, { stdout: "", backgroundTaskId: "s1" });
  left("2", "Monitor", { command: "tail -f log" }, { taskId: "m1" });
  left("3", "Agent", { prompt: "look" }, { isAsync: true, status: "async_launched", agentId: "a1" });
  const [end] = mapper.map(post("Interrupt")).events;
  assert.deepEqual([end.interrupted, end.helpers, end.jobs.map(job => job.id)], [true, 1, ["s1", "m1"]]);
  const over = task_id => mapper.map({ hook_event_name: "TaskOver", task_id }).events;
  assert.deepEqual(over("a1"), [{ type: "helpers", count: 0 }]);
  assert.deepEqual(over("a1"), [], "once");
  assert.deepEqual(over("s1").map(e => [e.type, e.jobs.length]), [["jobs", 1]]);
  assert.deepEqual(over("m1"), [{ type: "jobs" }]);
  assert.deepEqual(over("nobody"), []);
  mapper.map(post("Stop", { background_tasks: [shell("s2")] }));
  mapper.map(post("SessionEnd"));
  assert.equal(mapper.jobs.length, 0);
});

test("a notice says which work is over, and only Claude Code's own does", () => {
  const notice = (status, more = "") => `<task-notification>\n<task-id>b7b-1</task-id>\n${status && `<status>${status}</status>`}\n<summary>Task "x"</summary>${more}\n</task-notification>`;
  for (const status of ["completed", "failed", "killed"]) assert.equal(overIn(notice(status)), "b7b-1", status);
  assert.equal(overIn([{ type: "text", text: notice("completed") }]), "b7b-1");
  assert.equal(overIn(notice("", "<event>tick</event>")), "", "a watch with news goes on");
  assert.equal(overIn("Look at this: " + notice("completed")), "", "your own words are not one");
  for (const none of [undefined, null, "", [], [{}], 7]) assert.equal(overIn(none), "");
  assert.deepEqual([{ prompt: notice("completed") }, { source: "loop_wakeup", prompt: "go" }, { prompt: "go" }, {}].map(isByItself), [true, true, false, false]);
});
