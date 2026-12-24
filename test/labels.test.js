import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EVENT_TYPES } from "../src/events.js";
import { ASK_FAILED, COMMAND_WORDS, DETAIL_MAX, PLUGIN, POP_OUT, PREVIEWS, STATE_LABELS, askNote, askSpoken, askTitle, caption, describeEvent, formatClock, masked, needsYouNote, shortTarget, tileCaption, toolName, wantedBroadly } from "../src/labels.js";
import { STATES } from "../src/pet.js";

test("every state has a label, and every preview is a real state", () => {
  for (const state of STATES) assert.ok(STATE_LABELS[state], state);
  for (const [value, name] of PREVIEWS) {
    assert.ok(STATES.includes(value.split(":")[0]), value);
    assert.ok(name);
  }
  assert.deepEqual([...new Set(PREVIEWS.map(p => p[0].split(":")[0]))].sort(), [...STATES].sort(), "every state can be previewed");
});

const cap = view => { const { label, detail } = caption(view); return { label, detail }; };

test("caption says what the pet is doing", () => {
  assert.deepEqual(cap({ state: "working", tool: "Bash", target: "ls -la" }), { label: "Running", detail: "ls -la" });
  assert.deepEqual(cap({ state: "working", tool: "Bash", target: "npm test" }), { label: "Running the tests", detail: "npm test" });
  assert.deepEqual(cap({ state: "working", tool: "Bash", target: "git status" }), { label: "Using git", detail: "git status" });
  assert.deepEqual(cap({ state: "working", tool: "Bash", target: "npm install" }), { label: "Installing packages", detail: "npm install" });
  assert.deepEqual(cap({ state: "working", tool: "Grep", target: "applyDiscount" }), { label: "Searching for", detail: "\u201capplyDiscount\u201d" });
  assert.deepEqual(cap({ state: "working", tool: "Agent", target: "check edge cases" }), { label: "Calling a helper", detail: "check edge cases" });
  assert.deepEqual(cap({ state: "working", tool: "Mystery", target: "" }), { label: "Using Mystery", detail: "" });
  assert.deepEqual(cap({ state: "working", tool: "EnterPlanMode", target: "" }), { label: "Starting a plan", detail: "" });
  assert.deepEqual(cap({ state: "working", tool: "SomeNewTool_v2", target: "" }), { label: "Using some new tool v2", detail: "" }, "an unknown tool's name is at least put in words");
  assert.deepEqual(cap({ state: "working", tool: "", target: "" }), { label: "Working", detail: "" });
  assert.deepEqual(cap({ state: "working", tool: "NotebookEdit", target: "a.ipynb" }), { label: "Editing", detail: "a.ipynb" });
  assert.deepEqual(cap({ state: "working", tool: "TodoWrite", target: "" }), { label: "Updating its to-do list", detail: "" });
  assert.deepEqual(cap({ state: "working", tool: "mcp__github__create_issue", target: "x" }), { label: "Using a connector", detail: "github: create issue" });
  assert.deepEqual(cap({ state: "working", tool: "Mcp", target: "" }), { label: "Using a connector", detail: "" }, "the previewed pose");
  const asked = { state: "waiting", tool: "AskUserQuestion", act: { variant: "notice" } };
  assert.equal(caption(asked).detail, "Asked you a question");
  assert.deepEqual(cap({ ...asked, act: { variant: "wave" } }), { label: "Still waiting for you", detail: "Asked you a question" }, "he insists, and goes on saying what he wants");
  assert.equal(caption({ state: "waiting", tool: "", act: { variant: "notice" } }).detail, "Needs your go-ahead");
  assert.deepEqual(cap({ state: "idle" }), { label: "Thinking", detail: "" });
  assert.equal(caption({ state: "dizzy" }).detail, "Going in circles: same call, same answer");
  assert.equal(caption({ state: "asleep", act: { variant: "nap" } }).detail, "Finished its turn");
});

test("caption: what it is working on fits on one line, with the whole of it kept for a tooltip", () => {
  const read = caption({ state: "working", tool: "Read", target: "/Users/someone/projects/shop/src/components/Cart.jsx" });
  assert.deepEqual(read, { label: "Reading", detail: "\u2026/components/Cart.jsx", full: "/Users/someone/projects/shop/src/components/Cart.jsx" });
  assert.equal(caption({ state: "working", tool: "Edit", target: "src/cart.js" }).full, "", "nothing was cut, so there is nothing more to show");
  const script = caption({ state: "working", tool: "Bash", target: "cd /Users/someone/projects/shop && npm test 2>&1 | tail -5\necho done" });
  assert.deepEqual([script.label, script.detail], ["Running the tests", "npm test 2>&1 | tail -5 \u2026"]);
  const long = caption({ state: "working", tool: "Bash", target: "python3 scripts/convert.py --input " + "data/".repeat(30) + "in.csv" });
  assert.ok(long.detail.length <= DETAIL_MAX && long.detail.endsWith("\u2026"), long.detail);
  assert.ok(long.full.length > DETAIL_MAX);
  assert.equal(caption({ state: "working", tool: "WebFetch", target: "https://www.example.com/docs/page?token=secret#top" }).detail, "example.com/docs/page");
  assert.equal(shortTarget("Read", "a/" + "very-long-directory-name/".repeat(4) + "x".repeat(80) + ".js").length, DETAIL_MAX);
  for (const tool of ["Read", "Bash", "Grep", "WebFetch", "Agent", "Mystery"]) assert.ok(shortTarget(tool, "word ".repeat(100)).length <= DETAIL_MAX, tool);
  assert.equal(shortTarget("Read", ""), "");
  assert.equal(shortTarget("Bash", undefined), "");
});

test("caption: a command is named for what the whole of it does, and a previewed pose for itself", () => {
  const long = { state: "working", tool: "Bash", target: "cat > notes.md <<'EOF'" };
  assert.equal(caption({ ...long, kind: "test" }).label, "Running the tests", "the call's own kind, where the target is only the command's start");
  assert.equal(caption(long).label, "Running");
  assert.equal(caption({ state: "working", tool: "Bash", target: "", kind: "test", act: { variant: "git" } }).label, "Using git", "a preview is not named after the call it interrupted");
  assert.equal(caption({ state: "working", tool: "Read", target: "a.js", kind: "test", act: { variant: "code" } }).label, "Reading");
  for (const [value] of PREVIEWS) {
    const [state, tool, variant] = value.split(":");
    const { label, detail } = caption({ state, tool, target: "", act: { variant, since: 0 }, kind: "", others: 0, asking: null });
    assert.ok(label && !/undefined|null/.test(label + detail), value + ": " + label + " / " + detail);
  }
});

test("your turn is called that, in the Preview menu too, and is not thinking", () => {
  const names = Object.fromEntries(PREVIEWS);
  assert.deepEqual([names["idle::done"], names["idle::stopped"], names["idle::calm"]], ["Your turn: done", "Your turn: stopped", "Thinking: calm"]);
  assert.deepEqual(caption({ state: "idle", act: { variant: "done" } }), { label: "Your turn", detail: "Finished its turn", full: "" });
  assert.equal(caption({ state: "idle", act: { variant: "stopped" } }).detail, "You stopped it");
  assert.equal(caption({ state: "idle", act: { variant: "patient" } }).label, "Thinking");
});

test("caption: calls running at once are counted, and a permission request says what it is for", () => {
  assert.equal(caption({ state: "working", tool: "Read", target: "a.js", others: 2 }).detail, "a.js (+2 more at once)");
  assert.equal(caption({ state: "working", tool: "TodoWrite", target: "", others: 1 }).detail, "+1 more at once");
  const asking = { state: "waiting", tool: "", asking: { tool: "Bash", target: "npm publish" }, act: { variant: "notice" } };
  assert.deepEqual(caption(asking), { label: "Waiting for you", detail: "Wants your OK to run a command", full: "Wants your OK to run a command: npm publish" });
  assert.equal(caption({ ...asking, asking: { tool: "mcp__mail__send", target: "" } }).detail, "Wants your OK to use a connector");
  assert.equal(caption({ ...asking, asking: { tool: "Mystery", target: "" } }).detail, "Wants your OK to use a tool");
  assert.deepEqual(caption({ ...asking, act: { variant: "impatient" } }), { label: "Really needs you now", detail: "Wants your OK to run a command", full: "Wants your OK to run a command: npm publish" });
  assert.equal(caption({ state: "sick", facts: { sickCause: "rate_limit" }, act: { variant: "thermometer" } }).detail, "Hit a rate limit, so the turn stopped");
  assert.equal(caption({ state: "sick", facts: { sickCause: "" }, act: { variant: "thermometer" } }).detail, "An API error ended the turn");
});

test("on a small screen the state and its detail come apart, and one who waits says only what he wants", () => {
  assert.deepEqual(tileCaption({ state: "asleep", act: { variant: "nap" } }), { state: "Asleep", detail: "Finished its turn" });
  assert.deepEqual(tileCaption({ state: "working", tool: "Edit", target: "src/cart.js" }), { state: "Editing", detail: "src/cart.js" });
  assert.deepEqual(tileCaption({ state: "working", tool: "TodoWrite", target: "" }), { state: "Updating its to-do list", detail: "" });
  const asking = { state: "waiting", tool: "", asking: { tool: "Bash", target: "npm publish" }, act: { variant: "notice" } };
  assert.deepEqual(tileCaption(asking), { state: "Wants your OK to run a command", detail: "" }, "the flag already says that he waits");
});

test("a click that did not get through is said for as long as the request stands, with the countdown", () => {
  const ask = { kind: "permission", tool: "Bash", complete: true };
  assert.equal(askNote(ask, 30), "Claude Code asks you itself in 30 s.");
  assert.equal(askNote(ask, 30, true), ASK_FAILED + " Claude Code asks you itself in 30 s.");
});

test("what a screen reader is told when somebody asks", () => {
  const title = askTitle({ kind: "permission", tool: "Bash" }, "shop");
  assert.equal(askSpoken(title), "Wants your OK to run a command in shop. Answer beside the pet, or in Claude Code.");
  assert.equal(needsYouNote("Wren", title), "Wren needs you. Wants your OK to run a command in shop.");
  assert.equal(needsYouNote("Wren"), "Wren needs you.");
});

test("describeEvent covers every event type without throwing", () => {
  for (const type of EVENT_TYPES) assert.doesNotThrow(() => describeEvent({ t: 0, type }));
  assert.equal(describeEvent({ type: "tool_start", tool: "Read", target: "a.js" }), "Reading a.js");
  assert.equal(describeEvent({ type: "tool_start", tool: "Read", target: "/home/me/work/app/src/a.js" }), "Reading \u2026/src/a.js");
  assert.equal(describeEvent({ type: "tool_start", tool: "Read", target: "/home/me/work/app/src/a.js" }, { full: true }), "Reading /home/me/work/app/src/a.js");
  assert.equal(describeEvent({ type: "tool_start", tool: "Bash", target: "npm test" }), "Running the tests: npm test");
  assert.equal(describeEvent({ type: "tool_start", tool: "Bash", target: "ls" }), "Running ls");
  assert.equal(describeEvent({ type: "tool_start", tool: "Glob", target: "**/*.js" }), "Looking for files: **/*.js");
  assert.equal(describeEvent({ type: "tool_start", tool: "WebSearch", target: "rounding in js" }), "Searching the web: \u201crounding in js\u201d");
  assert.equal(describeEvent({ type: "tool_start", tool: "Task", target: "check edge cases" }), "Calling a helper: check edge cases");
  assert.equal(describeEvent({ type: "tool_start", tool: "SendMessage", target: "" }), "Calling a helper");
  assert.equal(describeEvent({ type: "tool_start", tool: "Mystery" }), "Using Mystery");
  assert.equal(describeEvent({ type: "tool_start" }), "Using a tool");
  assert.equal(describeEvent({ type: "tool_start", tool: "mcp__0123456789abcdef0123__list_files", target: "q" }), "Using list files");
  assert.equal(describeEvent({ type: "tool_start", tool: "TodoWrite" }), "Updating its to-do list");
  assert.equal(describeEvent({ type: "tool_start", tool: "ExitPlanMode" }), "Has a plan for you to approve");
  assert.equal(describeEvent({ type: "tool_end", tool: "AskUserQuestion", ok: false }), "You answered");
  assert.equal(toolName("mcp__"), "connector");
  assert.equal(toolName(undefined), "tool");
  assert.equal(describeEvent({ type: "assistant_text" }), null);
  assert.equal(describeEvent({ type: "assistant_text", final: true }), "Reported back to you");
});

test("describeEvent: a call that simply worked needs no second line; what went wrong, or was stopped, does", () => {
  assert.equal(describeEvent({ type: "tool_end", tool: "Read", target: "a.js", ok: true }), null);
  assert.equal(describeEvent({ type: "tool_end" }), null);
  assert.equal(describeEvent({ type: "tool_end", tool: "Bash", target: "ls", ok: false }), "Failed: running ls");
  assert.equal(describeEvent({ type: "tool_end", tool: "Edit", target: "/a/b/c/d.js", ok: false }), "Failed: editing \u2026/c/d.js");
  assert.equal(describeEvent({ type: "tool_end", tool: "mcp__claude-in-chrome__navigate", target: "q", ok: false }), "Failed: using claude in chrome: navigate");
  assert.equal(describeEvent({ type: "tool_end", ok: false }), "Failed: using a tool");
  assert.equal(describeEvent({ type: "tool_end", tool: "Bash", target: "npm test", ok: true }), "The tests passed");
  assert.equal(describeEvent({ type: "tool_end", tool: "Bash", target: "npm test", ok: false }), "The tests failed");
  assert.equal(describeEvent({ type: "tool_end", tool: "Bash", target: "rm -rf x", ok: false, rejected: true }), "You said no to that");
  assert.equal(describeEvent({ type: "tool_end", tool: "Read", target: "a.js", cancelled: true }), "Cut short: reading a.js");
});

test("swarming says how many helpers are still out, and the pop-out button says what a click does now", () => {
  assert.deepEqual(cap({ state: "swarming", babies: 1, act: { variant: "buzz" } }), { label: "Swarming", detail: "1 helper still at work" });
  assert.deepEqual(cap({ state: "swarming", babies: 4, act: { variant: "hive" } }), { label: "Swarming", detail: "4 helpers still at work" });
  assert.equal(cap({ state: "swarming", babies: 0, act: { variant: "buzz" } }).detail, "Helpers are still at work");
  assert.deepEqual(tileCaption({ state: "swarming", babies: 2, act: { variant: "buzz" } }).state, "Swarming");
  assert.deepEqual(POP_OUT.out[0], "Pop out");
  assert.notEqual(POP_OUT.out[1], POP_OUT.back[1]);
});

test("describeEvent: who did what", () => {
  assert.equal(describeEvent({ type: "prompt" }), "You sent a prompt");
  assert.equal(describeEvent({ type: "prompt", queued: true }), "You sent a message mid-turn");
  assert.equal(describeEvent({ type: "prompt", command: true }), "You ran a slash command");
  assert.equal(describeEvent({ type: "prompt", from: "agent" }), "Another agent sent instructions");
  assert.equal(describeEvent({ type: "turn_end" }), "Finished its turn");
  assert.equal(describeEvent({ type: "turn_end", interrupted: true }), "You stopped it");
  assert.equal(describeEvent({ type: "turn_end", helpers: 2 }), "Finished its turn, with 2 helpers still at work");
  assert.equal(describeEvent({ type: "turn_end", helpers: 0 }), "Finished its turn");
  assert.deepEqual([describeEvent({ type: "helpers", count: 1 }), describeEvent({ type: "helpers", count: 0 })], [null, "Its helpers have finished"]);
  assert.equal(describeEvent({ type: "waiting" }), "Asked for your go-ahead");
  assert.equal(describeEvent({ type: "waiting", tool: "Write", target: "a.js" }), "Asked for your OK to write a file");
  assert.equal(describeEvent({ type: "error" }), "An API error stopped the turn");
  assert.equal(describeEvent({ type: "error", reason: "rate_limit" }), "Hit a rate limit");
});

test("no wording leaks a raw identifier, and every line is one line", () => {
  const tools = ["Read", "Edit", "Write", "Bash", "Grep", "Glob", "WebSearch", "WebFetch", "Agent", "Task", "TodoWrite", "NotebookEdit", "ToolSearch",
    "SubagentHandback", "SendUserFile", "Skill", "mcp__a1b2c3d4-e5f6-7890-abcd-ef0123456789__batch", "mcp__claude_in_chrome__read_page"];
  for (const tool of tools) {
    for (const e of [{ type: "tool_start", tool, target: "line one\nline two" }, { type: "tool_end", tool, target: "x", ok: false }, { type: "waiting", tool }]) {
      const line = describeEvent(e);
      assert.ok(!/mcp__|[a-z][A-Z]|_|\n|[0-9a-f]{8}-/.test(line), tool + ": " + line);
    }
    const { label, detail } = caption({ state: "working", tool, target: "a\nb" });
    assert.ok(!/mcp__|[a-z][A-Z]|_|\n|[0-9a-f]{8}-/.test(label + detail), tool + ": " + label + " / " + detail);
  }
});

test("formatClock", () => {
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(59999), "0:59");
  assert.equal(formatClock(83000), "1:23");
  assert.equal(formatClock(3599000), "59:59");
  assert.equal(formatClock(3600000), "1:00:00");
  assert.equal(formatClock(3725000), "1:02:05");
  assert.equal(formatClock(-5), "0:00");
});

test("the README lists every command of the plugin, and nothing it says names one that is not there", () => {
  const commands = ["/shellmate", ...COMMAND_WORDS.map(word => "/shellmate " + word), "/shellmate-dashboard", "/shellmate-off", "/shellmate-on"];
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.deepEqual([...readme.matchAll(/^\| `(\/shellmate[^`]*)` \|/gm)].map(match => match[1]), commands);
  const said = Object.values(PLUGIN).filter(text => typeof text !== "object").map(text => (typeof text === "function" ? String(text("Pip")) : text)).join("\n");
  for (const [, command, word] of said.matchAll(/(\/shellmate(?:-[a-z]+)?)(?: ([a-z]+))?/g)) {
    assert.ok(commands.includes(command), command);
    assert.ok(!word || COMMAND_WORDS.includes(word) || /^(?:brings|makes|shows|and|turn|turns|to)$/.test(word), command + " " + word);
  }
});

const KINDS = {
  commit: ["Committing", "Committed the changes", "The commit failed", "Wants your OK to commit"],
  join: ["Merging a branch", "Merged a branch", "The merge failed", "Wants your OK to merge a branch"],
  push: ["Pushing", "Pushed the changes", "The push failed", "Wants your OK to push"],
  pr: ["Opening a pull request", "Opened a pull request", "The pull request failed", "Wants your OK to open a pull request"],
  merge: ["Merging a pull request", "Merged a pull request", "The merge failed", "Wants your OK to merge a pull request"],
  release: ["Publishing a release", "Published a release", "The release failed", "Wants your OK to publish a release"],
};

test("whatever is shipped goes by its own name: while he is at it, when it is done, when it fails, and when he wants your OK", () => {
  for (const [ships, [atIt, done, failed, wants]] of Object.entries(KINDS)) {
    const call = { tool: "Bash", target: "x", ships };
    assert.equal(caption({ state: "working", ...call }).label, atIt);
    assert.equal(caption({ state: "working", tool: "mcp__github__x", target: "", ships }).label, atIt, "through a connector too");
    assert.equal(caption({ state: "party", facts: { partyCause: ships }, act: { variant: ["commit", "join"].includes(ships) ? "committed" : ships === "pr" ? "opened" : "shipped" } }).detail, done);
    assert.equal(caption({ state: "sad", facts: { sadCause: ships }, act: { variant: "wince" } }).detail, failed);
    assert.equal(caption({ state: "waiting", tool: "", asking: call, act: { variant: "notice" } }).detail, wants);
    assert.equal(describeEvent({ type: "waiting", ...call }), "Asked for your OK to " + wants.slice("Wants your OK to ".length));
    assert.ok(describeEvent({ type: "tool_start", ...call }).startsWith(atIt));
    assert.equal(describeEvent({ type: "tool_end", ok: true, ...call }), done);
  }
  assert.equal(caption({ state: "working", tool: "Bash", target: "npm test && git push", ships: "push", act: { variant: "test" } }).label, "Running the tests", "the tests come first");
  assert.equal(caption({ state: "working", tool: "Bash", target: "x", ships: "constructor" }).label, "Running", "nothing but these");
  assert.equal(caption({ state: "working", tool: "Bash", target: "", act: { variant: "pr" } }).label, "Opening a pull request", "a previewed pose is named for itself");
});

test("a question is said in its own words, and the app's cards say what they are about", () => {
  const ask = (more, variant = "question") => caption({ state: "waiting", tool: "", act: { variant }, ...more });
  assert.deepEqual(ask({ question: "Commit this work?" }), { label: "Waiting for you", detail: "Commit this work?", full: "" });
  const long = "Should I " + "really ".repeat(20) + "do it?", said = ask({ question: long });
  assert.ok(said.detail.length <= DETAIL_MAX);
  assert.equal(said.full, long);
  assert.equal(ask({ tool: "AskUserQuestion", target: "Which one? (+1 more)" }, "notice").detail, "Which one? (+1 more)");
  const card = (kind, variant = "notice") => ask({ asking: { tool: "mcp__x__y", target: "", card: kind } }, variant).detail;
  assert.deepEqual(["chat", "app", "site", "folder"].map(kind => card(kind)), ["Asked if this should be a new chat", "Wants your OK to use an app", "Wants your OK to use a website", "Wants you to pick a folder"]);
  assert.equal(card("app", "impatient"), "Wants your OK to use an app");
  assert.equal(describeEvent({ type: "turn_end", question: "Commit this work?" }), "Asked you: Commit this work?");
});

test("a password or a key in a command, a question or a link is not shown to whoever looks over your shoulder", () => {
  for (const [text, shown] of [
    ["OPENAI_API_KEY=sk-proj-abc123 node x.js", "OPENAI_API_KEY=… node x.js"], ["curl -H 'Authorization: Bearer ghp_abcdefghijk' https://x.y", "curl -H 'Authorization: Bearer …' https://x.y"],
    ["https://bob:hunter2@host.com/p", "https://host.com/p"], ["mysql --password hunter2 db", "mysql --password … db"], ["mysql --password=hunter2 db", "mysql --password=… db"], ['export TOKEN="a b c" && x', "export TOKEN=… && x"], ["PASSWORD='x y' go", "PASSWORD=… go"],
  ]) assert.equal(masked(text), shown);
  for (const text of ["git log --author=key", "src/tokens.js", "npm test -- --grep key", "Fix basic authentication flow", "echo $API_KEY", "a=1 b=2", "git clone https://github.com/a/b@v1"]) assert.equal(masked(text), text);
  for (const full of [false, true]) {
    assert.ok(!shortTarget("Bash", "DB_PASSWORD=hunter2 npm start", full).includes("hunter2"));
    assert.ok(!shortTarget("WebFetch", "https://example.test/a?token=hunter2", full).includes("hunter2"));
  }
});

test("what he wants from you is told to other chats in words of our own, never in the chat's", () => {
  const wants = more => wantedBroadly({ state: "waiting", tool: "Bash", target: "", asking: null, question: "", ...more });
  assert.equal(wants({ question: "Drop the SECRET table?" }), "Asked you a question");
  assert.equal(wants({ tool: "AskUserQuestion", target: "Drop the SECRET table?" }), "Asked you a question");
  assert.equal(wants({ tool: "ExitPlanMode", target: "SECRET plan" }), "Has a plan for you to approve");
  assert.equal(wants({ asking: { tool: "Bash", target: "rm SECRET", ships: "" } }), "Wants your OK to run a command");
  assert.equal(wants({ asking: { tool: "Bash", target: "git push SECRET", ships: "push" } }), "Wants your OK to push");
  assert.equal(wants({}), "");
  assert.equal(wantedBroadly({ state: "working", tool: "Bash", asking: { tool: "Bash" }, question: "x" }), "");
});

test("how long it has been is said in as few letters as can be", () => {
  const { lasted } = PLUGIN;
  assert.deepEqual([-1, 0, 1, 59, 60, 185].map(m => lasted(m, false)), ["", "< 1 min", "1 min", "59 min", "1 h", "3 h"]);
  assert.deepEqual([-1, 0, 1, 59, 60, 185].map(m => lasted(m, true)), ["", "just now", "1 min ago", "59 min ago", "1 h ago", "3 h ago"]);
});
