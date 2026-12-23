/**
 * Claude Code transcript (JSONL) -> normalized events.
 *
 * This is the only file that knows the raw transcript format. That format is
 * not formally documented and can change between releases, so parsing is best
 * effort: unknown line types and malformed lines are skipped, never fatal, and
 * every field beyond the basic message shape is optional.
 *
 * What it relies on:
 *  - "assistant" lines carry one block of a reply each (text, a tool call, or
 *    thinking); the lines of one reply share `message.id` and repeat its usage.
 *  - "user" lines carry tool results, and also everything else the model is
 *    shown as the user's turn: typed prompts, slash commands and their output,
 *    system reminders, the summary a compaction leaves, "[Request interrupted
 *    by user]". Only the first of those is a prompt.
 *  - A prompt typed while the agent is busy arrives as an "attachment" line.
 */
import { callKey, finalize, resultKey, targetFor } from "./events.js";
import { WRAP_UP, askedInBox, blameFor, cardKind, commandFacts, lastQuestion, shipKind, testsFailed, wasBoxShown, wasShipped } from "./rules.js";

/**
 * Context window sizes, in tokens, smallest first. Transcripts do not say which
 * one a session had, so the smallest that fits the fullest moment is assumed.
 */
export const CONTEXT_LIMITS = Object.freeze([200000, 1000000]);

/** The context window a session most likely had, given the most tokens it ever held. */
export function inferContextLimit(mostUsed) {
  return CONTEXT_LIMITS.find(limit => mostUsed <= limit) || CONTEXT_LIMITS[CONTEXT_LIMITS.length - 1];
}

/** Tokens a reply had in view: its whole input, cached or not. */
export const inContext = u => (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
/** Tokens a reply processed for the first time: new input, input written to the cache, and output. Context re-read from the cache is not spent again. */
export const spent = u => (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);

/**
 * What the app calls a chat, from the end of its transcript, or "" if that does not say. Every rename adds a line, so
 * the last one counts. The first line may be cut off, and the last one still being written.
 */
export function chatTitle(tail) {
  for (const line of String(tail).split("\n").reverse()) {
    if (!line.includes('"custom-title"')) continue;
    try {
      const { type, customTitle } = JSON.parse(line);
      if (type === "custom-title" && typeof customTitle === "string" && customTitle.trim()) return customTitle.trim();
    } catch { /* half a line */ }
  }
  return "";
}

function readObjects(text) {
  const src = String(text).trim();
  let objs = [];
  if (src.startsWith("[")) {
    try { objs = JSON.parse(src); } catch { objs = []; }
    if (!Array.isArray(objs)) objs = [];
  }
  if (!objs.length) {
    for (const line of src.split("\n")) {
      if (!line.trim()) continue;
      try { objs.push(JSON.parse(line)); } catch { /* skip a bad line */ }
    }
  }
  return objs.filter(o => o && typeof o === "object");
}

/* Text the harness writes into the user's turn. None of it was typed by the user. */
const REMINDERS = /^(?:\s*<system-reminder>[\s\S]*?<\/system-reminder>)+\s*/;
const HARNESS_TEXT = /^<(?:local-command-(?:stdout|stderr|caveat)|bash-(?:input|stdout|stderr)|task-notification|user-prompt-submit-hook|command-stdout)>/;
/** Word from something in the background. When nothing else is going on it starts a turn, though nobody asked for one. */
const NEWS = /^\s*<task-notification>/;
const LOCAL_OUTPUT = /^\s*<local-command-std(?:out|err)>/;
const SLASH_COMMAND = /^<command-(?:name|message)>/;
const INTERRUPTED = /^\[Request interrupted by user/;
/** How the harness words a tool result when the user said no to the call, or stopped it. */
const SAID_NO = /^The user doesn't want to (?:proceed with this tool use|take this action right now)/;

/** What a piece of "user" text really is: "typed", "command" (a slash command), "interrupt", or "" (written by the harness). */
function userText(text) {
  const body = String(text || "").replace(REMINDERS, "").trim();
  if (!body) return "";
  if (INTERRUPTED.test(body)) return "interrupt";
  if (SLASH_COMMAND.test(body)) return "command";
  return HARNESS_TEXT.test(body) ? "" : "typed";
}
const RANK = { "": 0, command: 1, typed: 2, interrupt: 3 };

const firstText = content => typeof content === "string" ? content
  : Array.isArray(content) ? String((content.find(part => part && typeof part.text === "string") || {}).text || "") : "";
const allText = content => typeof content === "string" ? content
  : Array.isArray(content) ? content.map(part => (part && typeof part.text === "string" ? part.text : "")).join("\n") : "";
/** The blocks of a message. A user message may be plain text; a reply is always a list. */
const blocksOf = o => Array.isArray(o.message.content) ? o.message.content
  : typeof o.message.content === "string" && o.type === "user" ? [{ type: "text", text: o.message.content }] : [];
const isMessage = o => Boolean(o.message) && typeof o.message === "object" && (o.type === "assistant" || o.type === "user");

/**
 * @param {string} text file contents: JSONL, or a JSON array
 * @param {{ contextLimit?: number }} [options] contextLimit overrides the inferred context window size
 * @returns {object[]} a finalized timeline; empty when nothing usable was found
 */
export function parseTranscript(text, { contextLimit } = {}) {
  const objs = readObjects(text);
  // A file that is already in the normalized format (for example an exported replay).
  if (objs.length && typeof objs[0].t === "number" && typeof objs[0].type === "string") return finalize(objs);

  // A helper agent's own transcript marks every line as a side conversation. Opened by itself, it is the session.
  const messages = objs.filter(isMessage);
  const helperFile = messages.length > 0 && messages.every(o => o.isSidechain);
  const side = o => Boolean(o.isSidechain) && !helperFile;

  /*
   * First pass: gather the lines of each reply, and note what follows each
   * message in its own conversation, so that the second pass knows where a
   * reply ends and whether it ended the turn.
   */
  const replies = new Map(), follows = new Array(objs.length), after = new Map();
  let fullest = 0;
  for (let i = objs.length - 1; i >= 0; i--) {
    const o = objs[i];
    if (!isMessage(o)) continue;
    const chain = side(o) ? "helper:" + o.agentId : "main";
    follows[i] = after.get(chain) || "nothing";
    after.set(chain, o.type === "assistant" ? "reply" : blocksOf(o).some(b => b && b.type === "tool_result") ? "result" : "user");
  }
  objs.forEach((o, i) => {
    if (o.type === "system" && o.compactMetadata && !side(o)) fullest = Math.max(fullest, Number(o.compactMetadata.preTokens) || 0);
    if (o.type !== "assistant" || !isMessage(o) || o.isApiErrorMessage) return;
    const msg = o.message, key = msg.id || i;
    if (!replies.has(key)) replies.set(key, { n: replies.size + 1, keyed: Boolean(msg.id), last: i, stop: null, calls: false, text: null, usage: null, counted: false });
    const r = replies.get(key);
    r.last = i;
    if (msg.stop_reason) r.stop = msg.stop_reason;
    // The lines of a reply repeat its usage, and the early ones can carry a partial count: the largest is the reply's.
    if (msg.usage && (!r.usage || (msg.usage.output_tokens || 0) > (r.usage.output_tokens || 0))) r.usage = msg.usage;
    if (msg.usage && !side(o)) fullest = Math.max(fullest, inContext(msg.usage));
    blocksOf(o).forEach((b, at) => {
      if (b && b.type === "tool_use") r.calls = true;
      else if (b && b.type === "text" && String(b.text || "").trim()) r.text = [i, at];
    });
  });
  // A reply ends the turn when it says so, or (where the stop reason is missing) when it called no tools and the agent did not carry on.
  for (const r of replies.values()) {
    r.ends = r.stop === "end_turn" || (r.stop !== "tool_use" && r.stop !== "pause_turn" && Boolean(r.text) && !r.calls && follows[r.last] !== "reply" && follows[r.last] !== "result");
  }
  const limit = contextLimit || inferContextLimit(fullest);

  const ev = [], calls = new Map(), open = new Map();
  let lastT = 0, seq = 0, command = null;   // command: when a slash command was typed that may yet turn out to start a turn
  // The question in the app's box at the end of this turn (undefined: there was no box), and what the last reply says. Then the
  // question the last turn ended with, and the one that is still open while a turn runs that nobody asked for (as in live.js).
  let boxed, lastWords = "", asked = "", before = "";

  /** Calls the main agent made that were never answered, because the user stepped in or the session was cut. */
  const closeOpen = (t, keepReply) => {
    for (const [id, call] of open) {
      if (keepReply !== undefined && (call.reply === keepReply || !call.keyed)) continue;
      open.delete(id);
      call.done = true;
      ev.push({ t, type: "tool_end", tool: call.tool, target: call.target, id: call.id, reply: call.reply, cancelled: true, agentId: null });
    }
  };

  const toolResult = (o, b, t, agentId) => {
    const call = calls.get(b.tool_use_id);
    if (!call || call.done) return;   // the call is not in this file (it was made before a resume), or was already closed
    call.done = true;
    open.delete(b.tool_use_id);
    const denied = o.toolDenialKind === "user-rejected";
    const rejected = denied || (Boolean(b.is_error) && SAID_NO.test(firstText(b.content)));
    const decision = o.permissionDecision;
    if ((denied || (decision && /^user/.test(String(decision.source)))) && call.start.type === "tool_start") {
      // The user was asked before this call could run. The transcript does not record when they
      // answered, so the wait is shown from the request up to the result.
      call.start.type = "waiting";
      if (!rejected) ev.push({ t, type: "tool_start", tool: call.tool, target: call.target, key: call.key, id: call.id, reply: call.reply, agentId, ...(call.kind && { kind: call.kind }), ...(call.ships && { ships: call.ships }) });
    }
    // A test run is judged by what it printed as well: piped through "tail", the command succeeds whatever the tests did.
    const said = allText(b.content), isLater = Boolean(o.toolUseResult && o.toolUseResult.backgroundTaskId);
    const ok = isLater || (!b.is_error && !(call.kind === "test" && testsFailed(said)));
    const end = { t, type: "tool_end", tool: call.tool, target: call.target, key: call.key, id: call.id, reply: call.reply, ok, result: resultKey(b.content), agentId };
    if (rejected) end.rejected = true;
    if (call.kind) end.kind = call.kind;
    if (isLater) end.later = true;
    else if (!ok && !rejected) end.blame = blameFor(call, said);
    else if (ok && !rejected && call.ships && wasShipped(said, call.ships)) end.ships = call.ships;
    if (call.boxed !== undefined && ok && !agentId && wasBoxShown(said)) boxed = call.boxed;
    ev.push(end);
    if (o.toolEndsTurn && !agentId) ev.push({ t, type: "turn_end" });
  };

  objs.forEach((o, i) => {
    const ts = Date.parse(o.timestamp);
    const t = Number.isFinite(ts) ? ts : lastT;
    lastT = t;
    const sub = side(o);
    const agentId = sub ? String(o.agentId || "sub") : null;
    const msg = isMessage(o) ? o.message : null;

    if (o.type === "assistant" && msg) {
      if (o.isApiErrorMessage) {
        if (sub) return;
        closeOpen(t);
        const reason = typeof o.error === "string" && /^[a-z_]{1,40}$/.test(o.error) ? o.error : undefined;
        ev.push(reason ? { t, type: "error", reason } : { t, type: "error" });
        return;
      }
      const r = replies.get(msg.id || i);
      if (!sub) {
        if (r.keyed) closeOpen(t, r.n);
        // A slash command the agent answered was a prompt after all (a skill, say, and not a local command like /model).
        if (command !== null) { ev.push({ t: command, type: "prompt", command: true }); command = null; }
      }
      // A reply's tokens are counted once, on the first thing it visibly does.
      let extra = null;
      if (r.usage && !r.counted) {
        extra = { tokens: spent(r.usage) };
        if (!sub) extra.contextUsed = Math.min(1, inContext(r.usage) / limit);
      }
      const add = e => { if (extra) { Object.assign(e, extra); extra = null; r.counted = true; } ev.push(e); return e; };
      blocksOf(o).forEach((b, at) => {
        if (!b) return;
        if (b.type === "tool_use") {
          const call = { id: ++seq, tool: String(b.name || "Tool"), target: targetFor(String(b.name), b.input), key: callKey(b.input), reply: r.n, keyed: r.keyed, done: false };
          // A shell command is judged whole here: the target keeps only its first 200 characters, and real commands are often long scripts.
          if (call.tool === "Bash" && b.input && typeof b.input.command === "string") Object.assign(call, commandFacts(b.input));
          else call.ships = shipKind(call.tool);
          call.start = add({ t, type: "tool_start", tool: call.tool, target: call.target, key: call.key, id: call.id, reply: r.n, agentId });
          if (call.kind) call.start.kind = call.kind;
          if (call.ships) call.start.ships = call.ships;
          if (call.tool === WRAP_UP) call.boxed = askedInBox(b.input);
          const card = sub ? "" : cardKind(call.tool, b.input);
          if (card) ev.push({ t, type: "waiting", tool: call.tool, target: call.target, id: call.id, card, agentId });
          if (b.id) { calls.set(b.id, call); if (!sub) open.set(b.id, call); }
        } else if (b.type === "text" && String(b.text || "").trim()) {
          // About four characters to a token; the pet talks for longer when more was said.
          const final = r.ends && r.text[0] === i && r.text[1] === at;
          add({ t, type: "assistant_text", out: Math.max(1, Math.ceil(b.text.trim().length / 4)), final, reply: r.n, agentId });
          if (final && !sub) lastWords = b.text;
        }
      });
      if (i === r.last) {
        // Nothing was said or done (thinking only), but the tokens still count.
        if (extra) add({ t, type: "assistant_text", out: 0, agentId });
        if (r.ends && !sub) {
          asked = boxed || lastQuestion(lastWords) || (boxed === undefined ? before : "");
          ev.push({ t, type: "turn_end", ...(asked && { question: asked }) });
          boxed = undefined; lastWords = before = "";
        }
      }
    } else if (o.type === "user" && msg) {
      let kind = "";
      for (const b of blocksOf(o)) {
        if (!b) continue;
        if (b.type === "tool_result") { toolResult(o, b, t, agentId); continue; }
        if (sub || o.isMeta || o.isCompactSummary) continue;
        if (b.type === "text" && LOCAL_OUTPUT.test(String(b.text || ""))) command = null;   // the command was a local one; no turn began
        const k = b.type === "text" ? userText(b.text) : b.type === "image" || b.type === "document" ? "typed" : "";
        if (RANK[k] > RANK[kind]) kind = k;
      }
      if (sub) return;
      // The summary a compaction leaves behind is shown to the model as a user message. Nobody typed it.
      if (o.isCompactSummary && !(ev.length && ev[ev.length - 1].type === "compact")) ev.push({ t, type: "compact" });
      const isNews = !kind && NEWS.test(firstText(msg.content));
      if (kind || isNews) { closeOpen(t); command = null; boxed = undefined; lastWords = ""; before = isNews ? asked || before : ""; asked = ""; }
      if (isNews) ev.push({ t, type: "prompt", from: "task" });
      if (kind === "interrupt") ev.push({ t, type: "turn_end", interrupted: true });
      else if (kind === "command") command = t;
      else if (kind === "typed") {
        // In a helper's own transcript the prompt is its task, written by the agent that called it.
        const fromAgent = helperFile || Boolean(o.origin && o.origin.kind && o.origin.kind !== "human");
        ev.push(fromAgent ? { t, type: "prompt", from: "agent" } : { t, type: "prompt" });
      }
    } else if (o.type === "system" && !sub && /compact/i.test(String(o.subtype || ""))) {
      const kept = Number(o.compactMetadata && o.compactMetadata.postTokens);
      ev.push(kept > 0 ? { t, type: "compact", contextUsed: Math.min(1, kept / limit) } : { t, type: "compact" });
    } else if (o.type === "attachment" && !sub && o.attachment && o.attachment.type === "queued_command") {
      // Something the user typed while the agent was busy, handed to it mid-turn. (Reminders and task notices use this line type too.)
      const a = o.attachment;
      const human = !a.isMeta && a.commandMode === "prompt" && (!a.origin || a.origin.kind === "human");
      if (human && (typeof a.prompt !== "string" || userText(a.prompt) === "typed")) ev.push({ t, type: "prompt", queued: true });
    }
  });
  return finalize(ev);
}
