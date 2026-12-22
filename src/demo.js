/**
 * The demo dashboard: made-up sessions that run for as long as you watch, with
 * no server and no Claude Code. Each is a script of hook posts, put through the
 * same HookMapper as real ones, and what comes out is told to the page in the
 * messages the live server would send (scripts/live.js). No DOM, no network.
 */
import { HookMapper, describeAsk } from "./live.js";

/** How long a request waits for a click before the made-up user answers it "in Claude Code". */
export const DEMO_ASK_MS = 45000;
/** The made-up context window, and what a tool call puts in it. */
const WINDOW = 200000, CALL_TOKENS = 9000;

const prompt = [0, { hook_event_name: "UserPromptSubmit" }];
const stop = (wait, said) => [wait, { hook_event_name: "Stop", last_assistant_message: said }];
const rest = ms => [ms, null];
/** A tool call that takes `ms`, after a breath of thinking. */
const call = (tool_name, tool_input, ms, { out = "ok", error = "", asks = false } = {}) => [
  [1800, { hook_event_name: "PreToolUse", tool_name, tool_input }],
  ...(asks ? [[300, { hook_event_name: "PermissionRequest", tool_name, tool_input }]] : []),
  [ms, error ? { hook_event_name: "PostToolUseFailure", tool_name, tool_input, error } : { hook_event_name: "PostToolUse", tool_name, tool_input, tool_response: { stdout: out } }],
];
const tests = (passed, failed) => call("Bash", { command: "npm test" }, 4500, failed ? { error: `# pass ${passed}\n# fail ${failed}` } : { out: `# pass ${passed}\n# fail 0` });

/** Each session: its project, when it appears, and its script ([wait in ms, hook post]), which starts over at the end. */
const SESSIONS = Object.freeze([
  { project: "web-shop", from: 0, script: [prompt,
    ...call("Read", { file_path: "src/cart/discount.js" }, 5000), ...call("Edit", { file_path: "src/cart/discount.js" }, 5500), ...tests(11, 2),
    ...call("Edit", { file_path: "src/cart/rounding.js" }, 5500), ...tests(13, 0), stop(3500, "The discount is right now, and all the tests pass. ".repeat(4)), rest(12000)] },
  { project: "api-server", from: 0, script: [prompt,
    ...call("Read", { file_path: "db/migrations/042_orders.sql" }, 4000), ...call("Bash", { command: "npm run migrate -- --env staging" }, 4000, { asks: true }),
    ...call("Bash", { command: "git status" }, 3500), stop(3000, "The staging database is up to date. ".repeat(4)), rest(15000)] },
  { project: "notes", from: 0, script: [prompt, ...call("Glob", { pattern: "**/*.md" }, 4000), stop(3000, "There are 48 notes. ".repeat(5)), rest(75000)] },
  { project: "blog", from: 5000, script: [prompt,
    ...call("WebSearch", { query: "static site feeds" }, 5000), ...call("Write", { file_path: "posts/feeds.md" }, 6000),
    ...call("AskUserQuestion", { questions: [{ question: "When should this post go out?", header: "Date", multiSelect: false,
      options: [{ label: "Today", description: "As soon as the site is built" }, { label: "Monday", description: "With the newsletter" }] }] }, 1000),
    ...call("Bash", { command: "npm run build" }, 4500), stop(3000, "The post is ready. ".repeat(5)), rest(14000)] },
  { project: "data-pipeline", from: 10000, script: [prompt,
    ...[1, 2, 3, 4].flatMap(() => call("Grep", { pattern: "parseDate" }, 2200)), ...call("Task", { description: "check the time zones" }, 7000),
    ...call("Edit", { file_path: "jobs/import.py" }, 5000), [2500, { hook_event_name: "StopFailure", error: "rate_limit" }], rest(9000)] },
]);

export class Demo {
  /**
   * @param {(name: string, data: object) => void} tell takes each message, as the page takes the server's
   * @param {{ now?: () => number }} [options]
   */
  constructor(tell, { now = Date.now } = {}) {
    this.tell = tell;
    this.now = now;
    this.ids = 0;
    this.sessions = SESSIONS.map(({ project, from, script }, i) => ({
      s: "demo-" + i, project, script, at: 0, wait: from + script[0][0], here: false, mapper: new HookMapper(), useId: "", held: null, spent: 0, context: 0,
    }));
    tell("hello", { installed: true });
    this.step(0);
    tell("ready", {});
  }

  /** Let `ms` go by. */
  step(ms) {
    for (const session of this.sessions) {
      if (session.held) {
        session.held.left -= ms;
        if (session.held.left <= 0) this.#settle(session, "elsewhere");
        continue;
      }
      session.wait -= ms;
      while (session.wait <= 0 && !session.held) {
        const [, post] = session.script[session.at];
        session.at = (session.at + 1) % session.script.length;
        session.wait += session.script[session.at][0];
        if (post) this.#post(session, post);
      }
    }
  }

  #emit(session, events) { for (const e of events) this.tell("e", { ...e, s: session.s }); }

  #post(session, post) {
    if (!session.here) {
      session.here = true;
      this.tell("session", { s: session.s, project: session.project, window: WINDOW });
      this.#emit(session, [{ type: "session_start" }]);
    }
    const name = post.hook_event_name;
    if (name === "PreToolUse") session.useId = "call-" + ++this.ids;
    const payload = { session_id: session.s, tool_use_id: session.useId, ...post }, { events, waitId } = session.mapper.map(payload);
    this.#emit(session, events);
    if (name.startsWith("PostToolUse")) this.#spend(session);
    const ask = waitId === undefined ? null : describeAsk(payload);
    if (!ask) return;
    const id = "ask-" + ++this.ids;
    session.held = { id, waitId, ask, left: DEMO_ASK_MS };
    this.tell("ask", { id, s: session.s, until: this.now() + DEMO_ASK_MS, ...ask });
  }

  /** What a call cost, and, when the context window is nearly full, a compaction. */
  #spend(session) {
    session.spent += CALL_TOKENS;
    session.context += CALL_TOKENS * 2;
    if (session.context > WINDOW * 0.85) {
      session.context = WINDOW * 0.2;
      this.#emit(session, session.mapper.map({ session_id: session.s, hook_event_name: "PostCompact" }).events);
    }
    this.#emit(session, [{ type: "assistant_text", out: 0, tokens: CALL_TOKENS, contextUsed: session.context / WINDOW }]);
  }

  #settle(session, outcome) {
    const { id, waitId } = session.held;
    session.held = null;
    this.#emit(session, session.mapper.settle(waitId, outcome));
    this.tell("ask_done", { id, outcome });
  }

  /** Take a click, in the form the server takes it. It goes no further than this. */
  answer(id, body) {
    const session = this.sessions.find(one => one.held && one.held.id === id);
    if (!session) return;
    this.#settle(session, { allow: "allow", deny: "deny", answer: "answered" }[body.action] || "elsewhere");
  }
}
