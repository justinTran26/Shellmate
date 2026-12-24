/**
 * Claude Code hook posts -> normalized events. Live mode's counterpart of
 * parser.js, and the only file that knows what a hook payload looks like.
 *
 * Field names are those of the hooks reference
 * (https://code.claude.com/docs/en/hooks), checked against it in December 2026:
 *
 *  - every payload carries `hook_event_name` and `session_id`; one sent from
 *    inside a helper agent also carries `agent_id`;
 *  - tool events carry `tool_name`, `tool_input` and `tool_use_id`
 *    (PermissionRequest has no `tool_use_id`, so it is paired with the open
 *    call that has the same tool and input);
 *  - PostToolUse adds `tool_response`, PostToolUseFailure `error` and
 *    `is_interrupt`, PostToolBatch `tool_calls`, Stop `last_assistant_message`,
 *    StopFailure `error`, Notification `notification_type`.
 *
 * Like the parser it is best effort: a payload it does not recognise gives no
 * events, never an error. Nothing here keeps what a payload said: a command or
 * a path is cut to a short target, a result becomes a fingerprint, and what
 * the agent wrote becomes a length. Only a question it puts to you is kept, for
 * as long as it is open.
 */
import { TARGET_KEYS, callKey, resultKey, targetFor, targetOf } from "./events.js";
import { ASK_TOOLS, WRAP_UP, askedInBox, blameFor, cardKind, commandFacts, commandKind, lastQuestion, shipKind, staysOn, testsFailed, wasBoxShown, wasShipped } from "./rules.js";

/**
 * The hook events live mode listens to. SessionStart is not among them: it
 * accepts command hooks only, not HTTP ones, so a session starts, as far as
 * the pet is concerned, with the first thing it is seen to do.
 */
export const HOOK_EVENTS = Object.freeze([
  "UserPromptSubmit", "PreToolUse", "PermissionRequest", "PostToolUse", "PostToolUseFailure", "PostToolBatch",
  "Notification", "PostCompact", "Stop", "SubagentStop", "StopFailure", "Interrupt", "SessionEnd",
]);

/** Work in the background that is a helper: an agent, or a workflow of them. A shell left running is not. */
export const HELPER_TASKS = Object.freeze(["subagent", "workflow"]);
/** Work that is listed though it is over, should a list ever name any. */
const OVER = Object.freeze(["completed", "failed", "killed", "stopped", "cancelled", "canceled"]);
/**
 * Helpers nothing has been heard from for this long are taken to have finished: not every stop is sure to be heard. It is
 * long, for one that waits for a slow command is silent all that time, and he must not say he is done before he is.
 */
export const HELPERS_QUIET_MS = 30 * 60 * 1000;
/** How many helpers are at work in the background, from a hook's `background_tasks`; undefined if it does not say. `but`: one that is just stopping. */
function helpersIn(tasks, but = "") {
  if (!Array.isArray(tasks)) return undefined;
  return going(tasks).filter(task => HELPER_TASKS.includes(task.type) && task.id !== but).length;
}
const going = tasks => tasks.filter(task => task && typeof task === "object" && !OVER.includes(task.status));

/** A command left running in the background, as a call: what it is and what it is for. `stays`: it is a server or the like, which nobody waits for. */
function commandJob(id, command) {
  const text = String(command || "");
  return { id: String(id), tool: "Bash", target: targetFor("Bash", { command: text }), kind: commandKind(text), ...(staysOn(text) && { stays: true }) };
}
/** Everything else that goes on in the background, from the same list: commands, watches and what is yet to be invented. */
const jobsIn = tasks => going(tasks).filter(task => !HELPER_TASKS.includes(task.type))
  .map(task => (task.type === "shell" ? commandJob(task.id, task.command) : { id: String(task.id), tool: task.type === "monitor" ? WATCH : "", target: "", kind: "" }));
const WATCH = "Monitor";

/** What Claude Code writes when something in the background has news. A prompt that begins with it is not yours. */
const NEWS = /^\s*<task-notification>/;
/**
 * Which work in the background is over, from a notice of Claude Code's own, or "". With you stopping it, this is all
 * there is to hear: no turn begins.
 * @param {string | { text?: string }[]} notice its text, or the blocks it is made of
 */
export function overIn(notice) {
  const text = Array.isArray(notice) ? String(notice[0]?.text ?? "") : String(notice || "");
  if (!NEWS.test(text)) return "";
  const status = /<status>\s*([a-z_]+)\s*<\/status>/.exec(text)?.[1];
  return OVER.includes(status) ? /<task-id>\s*([\w-]+)\s*<\/task-id>/.exec(text)?.[1] ?? "" : "";
}

/** Notifications that mean something is waiting on the user. A permission prompt is normally reported sooner, by PermissionRequest. */
export const WAITING_NOTIFICATIONS = Object.freeze(["permission_prompt", "elicitation_dialog", "elicitation_url_dialog"]);

/** Where a prompt came from that nobody wrote: a scheduled task, or word from work in the background. A turn begins, but you have not answered anything. */
const BY_ITSELF = Object.freeze(["system", "loop_wakeup", "schedule_wakeup"]);
/** Whether a prompt is one of those. Not every version of Claude Code says where one came from. */
export const isByItself = ({ source, prompt }) => BY_ITSELF.includes(source) || NEWS.test(String(prompt || ""));

/** Hook events after which the session's token counts are worth reading again. */
export const USAGE_EVENTS = Object.freeze(["UserPromptSubmit", "PostToolUse", "PostToolUseFailure", "PostToolBatch", "PostCompact", "Stop"]);

/** How the harness words it when you stopped a call, and when you said no to one. */
const SAID_STOP = /\[Request interrupted by user(?: for tool use)?\]\s*$/;   // for a command you stopped, `is_interrupt` can still be false
const SAID_NO = /^The user doesn't want to (?:proceed with this tool use|take this action right now)/;

/** What a call ships, if it works. A shell command is judged whole. */
const shipsIn = (tool, input) => (tool === "Bash" ? (input && typeof input.command === "string" ? commandFacts(input).ships : "") : shipKind(tool));

/** A tool's answer as text: what a shell printed, or whatever else came back. */
function responseText(response) {
  if (typeof response === "string") return response;
  if (Array.isArray(response)) return response.map(part => (typeof part === "string" ? part : part && typeof part.text === "string" ? part.text : "")).join("\n");
  if (!response || typeof response !== "object") return "";
  if (typeof response.stdout === "string" || typeof response.stderr === "string") return (response.stdout || "") + "\n" + (response.stderr || "");
  try { return JSON.stringify(response); } catch { return ""; }
}

/** The most characters of a project's name that are passed on. */
export const PROJECT_MAX = 40;

/** What to call the project a session works in: the last part of the folder it was first seen in. */
export function projectName(cwd) {
  const parts = typeof cwd === "string" ? cwd.split(/[\\/]+/).filter(Boolean) : [];
  return parts.length ? plain(parts[parts.length - 1]).replace(/\s+/g, " ").trim().slice(0, PROJECT_MAX) : "";
}

const agentOf = payload => (typeof payload.agent_id === "string" && payload.agent_id ? payload.agent_id : null);

/**
 * Follows one session's hook posts and turns each into normalized events
 * (without `t`: the receiver stamps them). It remembers which calls are open,
 * because a hook says "this call ended" by id and the pet wants to know which
 * tool that was, and because nothing announces a call that was refused: that
 * is worked out from what did not happen.
 */
export class HookMapper {
  /** @param {{ hearsEnds?: boolean }} [options] hearsEnds: it is told of everything in the background that ends (see TaskOver), so nothing is taken to have finished */
  constructor({ hearsEnds = false } = {}) {
    this.hearsEnds = hearsEnds;
    this.calls = new Map();     // tool_use_id -> { id, tool, target, key, kind, agentId, asked, waiting, waitId }
    this.loose = new Map();     // wait id -> agentId, for a wait that belongs to no call the pet is showing
    this.seq = 0;
    this.contextWindow = 0;     // tokens, when a payload says
    this.busy = false;          // a turn is in progress
    this.helpers = 0;           // helpers at work in the background, as last heard
    this.helpersAt = 0;         // when one of them, or their number, was last heard of
    this.out = new Set();       // their ids, as far as they are known
    this.running = [];          // everything else in the background: commands and watches (see commandJob)
    this.wakes = false;         // it has planned to go on by itself later on
    this.question = "";         // what the last turn ended with asking you, until you write again
    this.boxed = undefined;     // the same as the app shows it in this turn: "" for nothing, undefined as long as nothing is known
    this.before = "";           // a question from before a turn that began by itself: it is still open
  }

  /**
   * Call this now and then. Helpers that have been silent for long are taken to have finished.
   * @param {number} now ms, on the clock map() is given
   * @returns {object[]} events
   */
  tidy(now) {
    if (this.hearsEnds || !(this.helpers > 0) || now - this.helpersAt < HELPERS_QUIET_MS) return [];
    this.helpers = 0; this.out.clear();
    return [{ type: "helpers", count: 0 }];
  }

  /** What it is still waiting for in the background. A server is not: that stays on when all is done. */
  get jobs() { return this.running.filter(job => !job.stays); }

  /** What there is to say about the background when a turn ends, for the event that says so. What there is nothing of is left out. */
  get background() {
    const { jobs, running, wakes } = this;
    return { ...(jobs.length && { jobs }), ...(running.length > jobs.length && { serving: true }), ...(wakes && { wakes }) };
  }

  /** How the session's own calls that are still going on began, for somebody who comes in while they are. */
  get begun() { return [...this.calls.values()].filter(call => !call.agentId).map(call => call.start); }

  /**
   * @param {object} payload one hook post, as Claude Code sent it
   * @param {number} [now] when it came, in ms on any clock: only tidy() uses it
   * @returns {{ events: object[], waitId?: number }} waitId: the id of the wait this post is about
   *   (a permission request, or a question put to the user), for settle()
   */
  map(payload, now = 0) {
    if (!payload || typeof payload !== "object") return { events: [] };
    if (agentOf(payload) || payload.hook_event_name === "Stop" || !this.helpers) this.helpersAt = now;   // a helper's every step is heard, so one that is at work is not silent for long
    const size = payload.context_window && Number(payload.context_window.context_window_size);
    if (size > 0 && !agentOf(payload)) this.contextWindow = size;
    switch (payload.hook_event_name) {
      case "UserPromptSubmit":
        this.before = isByItself(payload) ? this.question || this.before : "";
        this.busy = true; this.question = ""; this.boxed = undefined;
        return { events: [{ type: "prompt", ...(isByItself(payload) && { from: "task" }) }] };
      case "PreToolUse": return this.#start(payload);
      case "PermissionRequest": return this.#permission(payload);
      case "PostToolUse": return { events: this.#end(payload, true) };
      case "PostToolUseFailure": return { events: this.#end(payload, false) };
      case "PostToolBatch": return { events: this.#batch(payload) };
      case "Notification": return { events: this.#notice(payload) };
      case "PostCompact": return { events: [{ type: "compact" }] };
      case "Stop": {
        const words = typeof payload.last_assistant_message === "string" ? payload.last_assistant_message.trim() : "", said = words.length;
        const question = this.boxed || lastQuestion(words) || (this.boxed === undefined ? this.before : "");
        this.#rest();
        this.question = question;
        // The turn is over, but helpers it sent into the background may still be at work: then it is not done.
        const helpers = helpersIn(payload.background_tasks);
        if (helpers !== undefined) {
          this.helpers = helpers;
          this.out = new Set(going(payload.background_tasks).filter(task => HELPER_TASKS.includes(task.type)).map(task => task.id));
          this.running = jobsIn(payload.background_tasks);
        }
        if (Array.isArray(payload.session_crons)) this.wakes = payload.session_crons.length > 0;
        // About four characters to a token, as in the parser; the pet talks for longer when more was said.
        return { events: [...(said ? [{ type: "assistant_text", out: Math.ceil(said / 4), final: true }] : []), { type: "turn_end", ...(helpers !== undefined && { helpers }), ...this.background, ...(question && { question }) }] };
      }
      case "SubagentStop": {
        // One helper fewer. The list, where there is one, may still name the one that is stopping, and during a
        // turn it may name helpers that are not in the background at all: so the count only ever goes down here.
        const agentId = agentOf(payload);
        if (!agentId) return { events: [] };
        this.out.delete(agentId);
        const listed = helpersIn(payload.background_tasks, agentId), helpers = Math.min(this.helpers, listed ?? Math.max(0, this.helpers - 1));
        // It may have been stopped in the middle of a call, or while it was asking you something.
        for (const [useId, call] of this.calls) if (call.agentId === agentId) this.calls.delete(useId);
        const events = this.#moveOn(agentId);
        if (helpers !== this.helpers) events.push({ type: "helpers", count: helpers });
        this.helpers = helpers;
        return { events };
      }
      case "StopFailure": {
        this.#rest();
        const reason = typeof payload.error === "string" && /^[a-z_]{1,40}$/.test(payload.error) ? payload.error : undefined;
        return { events: [reason ? { type: "error", reason } : { type: "error" }] };
      }
      // You stopped Claude. What it left running in the background goes on, and this says nothing about it: it is what was heard of.
      case "Interrupt": this.#rest(); return { events: [{ type: "turn_end", interrupted: true, ...(this.helpers > 0 && { helpers: this.helpers }), ...this.background }] };
      // Not a hook: something in the background has ended, `task_id` (see overIn).
      case "TaskOver": {
        const id = payload.task_id, left = this.running.filter(job => job.id !== id), events = [];
        if (this.out.delete(id)) events.push({ type: "helpers", count: this.helpers = Math.max(0, this.helpers - 1) });
        if (left.length < this.running.length) { this.running = left; events.push({ type: "jobs", ...this.background }); }
        return { events };
      }
      case "SessionEnd": this.#rest(); this.helpers = 0; this.out.clear(); this.running = []; this.wakes = false; return { events: [{ type: "session_end" }] };
      default: return { events: [] };
    }
  }

  /** The turn is over: nothing is running and nothing is pending. (The pet forgets it all on a turn_end too.) */
  #rest() {
    this.calls.clear(); this.loose.clear(); this.busy = false;
    this.question = ""; this.boxed = undefined; this.before = "";
  }

  /** An agent that has moved on has had its answer: its waits are over, but not one for a call that is still open. It can have asked about several at once. */
  #moveOn(agentId) {
    const events = [], open = [...this.calls.values()].map(call => call.waitId);
    for (const [id, owner] of this.loose) {
      if (owner !== agentId || open.includes(id)) continue;
      this.loose.delete(id);
      events.push({ type: "waiting", id, done: true });
    }
    return events;
  }

  #start(payload) {
    const useId = payload.tool_use_id, agentId = agentOf(payload);
    if (typeof useId !== "string" || !useId) return { events: [] };
    const tool = String(payload.tool_name || "Tool");
    // The same call can be posted twice (once to watch, once to be answered): the second adds nothing.
    const known = this.calls.get(useId);
    if (known) return { events: [], ...(ASK_TOOLS.includes(known.tool) && { waitId: known.id }) };
    const input = payload.tool_input;
    const call = { id: ++this.seq, tool, target: targetFor(tool, input), key: callKey(input), agentId, asked: false, waiting: false };
    if (tool === WRAP_UP) call.boxed = askedInBox(input);
    // A shell command is judged whole here: the target keeps only its first 200 characters.
    if (tool === "Bash" && input && typeof input.command === "string") Object.assign(call, commandFacts(input));
    else call.ships = shipKind(tool);
    this.calls.set(useId, call);
    if (!agentId) this.busy = true;   // a helper at work in the background does not make it this session's turn
    const start = { type: "tool_start", tool, target: call.target, key: call.key, id: call.id, agentId };
    if (call.kind) start.kind = call.kind;
    if (call.ships) start.ships = call.ships;
    call.start = start;
    // A card of the app's own: no hook says that it is up, but the call does not come back before you have answered it.
    const card = agentId ? "" : cardKind(tool, input);
    if (card) call.waiting = call.asked = true;
    return { events: [...(agentId ? this.#moveOn(agentId) : []), start, ...(card ? [{ type: "waiting", tool, target: call.target, id: call.id, card }] : [])], ...(ASK_TOOLS.includes(tool) && { waitId: call.id }) };
  }

  #permission(payload) {
    const tool = String(payload.tool_name || ""), agentId = agentOf(payload);
    // A question or a plan is already shown as waiting, from the moment the call started.
    if (!tool || ASK_TOOLS.includes(tool)) return { events: [] };
    const key = callKey(payload.tool_input), target = targetOf(payload.tool_input);
    const ships = shipsIn(tool, payload.tool_input), about = ships ? { ships } : {};
    // The request does not say which call it is for: it is the newest open one with this tool and this input that has not asked yet.
    let call = null;
    for (const c of this.calls.values()) if (c.tool === tool && c.key === key && c.agentId === agentId && !c.asked) call = c;
    if (call && !agentId) {
      call.asked = true; call.waiting = true;
      return { events: [{ type: "waiting", tool, target, id: call.id, ...about }], waitId: call.id };
    }
    // A helper's call (the pet does not show those), or a call this mapper never saw start: the wait stands by itself.
    const id = ++this.seq;
    if (call) { call.asked = true; call.waitId = id; }
    this.loose.set(id, agentId);
    return { events: [{ type: "waiting", tool, target, id, ...about }], waitId: id };
  }

  #end(payload, worked) {
    const call = this.calls.get(payload.tool_use_id);
    this.#leave(payload, worked);
    if (!call) return [];   // it started before anyone was listening
    this.calls.delete(payload.tool_use_id);
    const text = worked ? responseText(payload.tool_response) : String(payload.error || "");
    const isLater = Boolean(worked && payload.tool_response && payload.tool_response.backgroundTaskId);
    const end = { type: "tool_end", tool: call.tool, target: call.target, key: call.key, id: call.id, result: resultKey(text), agentId: call.agentId };
    // A test run is judged by what it printed as well: piped through "tail", the command succeeds whatever the tests did.
    end.ok = worked && !(call.kind === "test" && testsFailed(text));
    if (!worked && (payload.is_interrupt === true || SAID_STOP.test(text))) end.cancelled = true;   // cut short, which is not a failure
    if (isLater) { end.later = true; return [...(call.agentId ? this.#moveOn(call.agentId) : []), { ...end, ok: true }]; }
    if (!end.ok) end.blame = blameFor(call, text);
    if (call.kind) end.kind = call.kind;
    if (end.ok && call.ships && wasShipped(text, call.ships)) end.ships = call.ships;
    if (call.boxed !== undefined && worked && !call.agentId && wasBoxShown(text)) this.boxed = call.boxed;
    return [...(call.agentId ? this.#moveOn(call.agentId) : []), end];
  }

  /** What a call has left running in the background when it came back. The list at the end of the turn has it too, but not every turn gets that far. */
  #leave({ tool_name: tool, tool_input: input, tool_response: response }, worked) {
    if (!worked || !response || typeof response !== "object") return;
    const { backgroundTaskId, taskId, status, agentId } = response, add = job => { if (!this.running.some(({ id }) => id === job.id)) this.running.push(job); };
    if (backgroundTaskId) add(commandJob(backgroundTaskId, input && input.command));
    else if (tool === WATCH && taskId) add({ id: String(taskId), tool: WATCH, target: "", kind: "" });
    else if (status === "async_launched" && agentId && !this.out.has(agentId)) { this.out.add(agentId); this.helpers++; }
  }

  /**
   * A batch of calls has resolved. Any of them still open here never ran: the
   * user said no, or something else refused it. No other hook reports that.
   */
  #batch(payload) {
    const events = [];
    for (const done of Array.isArray(payload.tool_calls) ? payload.tool_calls : []) {
      const call = done && this.calls.get(done.tool_use_id);
      if (!call) continue;
      this.calls.delete(done.tool_use_id);
      const refused = call.asked || SAID_NO.test(responseText(done.tool_response));
      events.push({ type: "tool_end", tool: call.tool, target: call.target, key: call.key, id: call.id, agentId: call.agentId,
        ...(refused ? { rejected: true } : { cancelled: true }), ...(call.kind && { kind: call.kind }) });
    }
    return [...events, ...this.#moveOn(agentOf(payload))];   // everything it asked about has been settled, seen from here or not
  }

  #notice(payload) {
    if (!WAITING_NOTIFICATIONS.includes(payload.notification_type)) return [];
    const open = [...this.calls.values()].filter(c => !c.agentId);
    // Already shown as waiting: a permission request got here first, or a question is on screen.
    if (this.loose.size || open.some(c => c.waiting || ASK_TOOLS.includes(c.tool))) return [];
    // With one call open, the wait is that call's, and ends when it does. Otherwise it ends when the agent moves on.
    if (open.length === 1) {
      open[0].waiting = true; open[0].asked = true;
      return [{ type: "waiting", tool: open[0].tool, target: open[0].target, id: open[0].id, ...(open[0].ships && { ships: open[0].ships }) }];
    }
    return [{ type: "waiting" }];
  }

  /**
   * A call has been allowed and runs now, so nobody is waited for on its account.
   * Only the plugin hears of this; no hook post says it.
   * @param {string} useId the call's tool_use_id
   * @returns {object[]} events
   */
  allowed(useId) {
    const call = this.calls.get(useId);
    return call ? this.settle(call.waitId ?? call.id, "allow") : [];
  }

  /**
   * A wait was answered through the pet, or is known to have been answered elsewhere.
   * @param {number} waitId from map()
   * @param {"allow"|"deny"|"answered"|"elsewhere"} outcome "elsewhere": Claude Code stopped waiting for
   *   an answer from here, so the user gave one there. What they said is not known; yes is assumed, and a
   *   no shows up when the batch resolves.
   * @returns {object[]} events
   */
  settle(waitId, outcome) {
    if (this.loose.has(waitId)) {
      this.loose.delete(waitId);
      return [{ type: "waiting", id: waitId, done: true }];
    }
    for (const [useId, call] of this.calls) {
      if (call.id !== waitId) continue;
      if (ASK_TOOLS.includes(call.tool)) return [];   // the answer is the call's own end, which is on its way
      if (!call.waiting) return [];
      call.waiting = false;
      if (outcome !== "deny") return [{ type: "waiting", id: waitId, done: true }];
      this.calls.delete(useId);
      return [{ type: "tool_end", tool: call.tool, target: call.target, key: call.key, id: call.id, agentId: call.agentId, rejected: true, ...(call.kind && { kind: call.kind }) }];
    }
    return [];
  }
}

/* ---- answering through the pet ---- */

/** The most of a permission request, in characters, that the page is given to show. Longer than this and the pet will not offer to allow it. */
export const ASK_DETAIL_MAX = 2000;
const QUESTION_MAX = 4, OPTION_MAX = 12, TEXT_MAX = 600;

const cut = (value, max = TEXT_MAX) => String(value ?? "").slice(0, max);

/** Characters that are invisible, or that change the order or look of the text around them. A line break and a tab are neither. */
const UNSEEN = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;

/** Text with nothing in it that cannot be seen: such a character is spelled out, as in \u{202e}. */
const plain = text => text.replace(UNSEEN, c => (c === "\n" || c === "\t" ? c : "\\u{" + c.codePointAt(0).toString(16) + "}"));

/**
 * Everything a tool call would be run with, field by field, what it acts on
 * first. Nobody should allow a request they can only see part of, so if any of
 * it does not fit in `max` characters, `complete` is false.
 * @returns {{ fields: { name: string, value: string }[], complete: boolean }}
 */
function wholeCall(tool, input, max = ASK_DETAIL_MAX) {
  const fields = [];
  let left = max, complete = true;
  const add = (name, value) => {
    const raw = typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? String(value);
    const label = plain(name.slice(0, left + 1)), text = plain(raw.slice(0, left + 1));   // never more work than can be shown
    complete = name.length + raw.length <= left && label.length + text.length <= left;
    fields.push({ name: label.slice(0, left), value: text.slice(0, Math.max(0, left - label.length)) });
    left -= label.length + text.length;
  };
  add("tool", tool);
  if (!input || typeof input !== "object" || Array.isArray(input)) return { fields, complete: false };
  const rank = name => (TARGET_KEYS.includes(name) ? TARGET_KEYS.indexOf(name) : TARGET_KEYS.length);
  for (const name of Object.keys(input).sort((a, b) => rank(a) - rank(b))) {
    if (!complete) break;
    add(name, input[name]);
  }
  return { fields, complete };
}

/**
 * What the page needs in order to put a pending request to the user, or null
 * when it is not one the pet can answer (a plan to approve, a malformed
 * question). Only what has to be read to decide is passed on.
 *
 * @returns {null
 *   | { kind: "permission", tool: string, ships?: string, fields: { name: string, value: string }[], complete: boolean }
 *   | { kind: "question", questions: { question: string, header: string, multiSelect: boolean, options: { label: string, description: string }[] }[] }}
 */
export function describeAsk(payload) {
  if (!payload || typeof payload !== "object") return null;
  const tool = String(payload.tool_name || ""), input = payload.tool_input;
  if (payload.hook_event_name === "PermissionRequest") {
    if (!tool || ASK_TOOLS.includes(tool)) return null;
    const ships = shipsIn(tool, input);
    return { kind: "permission", tool, ...(ships && { ships }), ...wholeCall(tool, input) };
  }
  if (payload.hook_event_name === "PreToolUse" && tool === "AskUserQuestion") {
    const list = input && Array.isArray(input.questions) ? input.questions : [];
    if (!list.length || list.length > QUESTION_MAX) return null;
    const questions = [];
    for (const q of list) {
      const options = q && Array.isArray(q.options) ? q.options.filter(o => o && typeof o.label === "string" && o.label) : [];
      if (!q || typeof q.question !== "string" || !q.question || options.length < 2 || options.length > OPTION_MAX) return null;
      questions.push({ question: cut(q.question), header: cut(q.header, 60), multiSelect: q.multiSelect === true,
        options: options.map(o => ({ label: cut(o.label, 200), description: cut(o.description) })) });
    }
    // Two questions with the same wording could not be told apart in the answer, which is keyed by it.
    if (new Set(list.map(q => q.question)).size !== list.length) return null;
    return { kind: "question", questions };
  }
  return null;
}

/** The hook response that grants or refuses a permission request. Nothing is remembered: it is for this one call. */
export function permissionResponse(behavior) {
  if (behavior !== "allow" && behavior !== "deny") return null;
  const decision = behavior === "allow" ? { behavior } : { behavior, message: "The user said no to this on the Shellmate page." };
  return { hookSpecificOutput: { hookEventName: "PermissionRequest", decision } };
}

/**
 * The hook response that answers an AskUserQuestion call: the original input
 * with an `answers` object added, each question's text mapped to the label
 * chosen (several labels, for a multi-select question, joined with commas).
 *
 * @param {object} input the call's own `tool_input`
 * @param {Array<number|number[]>} picks per question, the index of the option chosen, or a list of them
 * @returns {object|null} null unless every question has an answer that is one of its own options
 */
export function questionResponse(input, picks) {
  const list = input && Array.isArray(input.questions) ? input.questions : [];
  if (!list.length || !Array.isArray(picks) || picks.length !== list.length) return null;
  const answers = {};
  for (let i = 0; i < list.length; i++) {
    const options = Array.isArray(list[i].options) ? list[i].options.filter(o => o && typeof o.label === "string" && o.label) : [];
    const multi = list[i].multiSelect === true;
    const chosen = Array.isArray(picks[i]) ? picks[i] : [picks[i]];
    if (!chosen.length || (!multi && chosen.length !== 1) || new Set(chosen).size !== chosen.length) return null;
    if (!chosen.every(n => Number.isInteger(n) && n >= 0 && n < options.length)) return null;
    answers[list[i].question] = chosen.map(n => options[n].label).join(", ");
  }
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow",
    permissionDecisionReason: "Answered on the Shellmate page", updatedInput: { ...input, answers } } };
}
