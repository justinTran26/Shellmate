/**
 * Normalized session events. Every event source (the transcript parser for a
 * replay, hook posts for live mode: see live.js) is converted into this one
 * format, and the pet only ever sees it.
 *
 *   {
 *     t: 1200,                // ms; rebased to start at 0 by finalize()
 *     type: "tool_start",     // one of EVENT_TYPES
 *     tool: "Bash",           // tool events, and a waiting event that is a permission request
 *     target: "npm test",     // file path, command or query: what the pet says it is working on (cut to 200 characters)
 *     kind: "test",           // optional, shell commands: what the command is for ("test", "git", "install", "run"; see
 *                             // commandKind in rules.js), judged on the whole command where the target is only its start
 *     ships: "push",          // optional: what the call ships, or wants your OK to ship: "commit", "join", "push", "pr", "merge" or
 *                             // "release" (see shipKind in rules.js). On a tool_end only if it did
 *     id: 7,                  // optional: pairs a tool_end (or a permission request) with its tool_start
 *     key: "1k2j3h",          // optional: identifies the exact call, so repeats can be spotted (see callKey)
 *     reply: 12,              // optional: which reply from the model this belongs to; calls in one reply run back to back
 *     ok: true,               // tool_end only: whether it worked. For a test run that means the tests passed, going by what it printed too
 *     result: "9x8y7z",       // tool_end, optional: a fingerprint of the answer (see resultKey)
 *     rejected: true,         // tool_end, optional: the user said no to the call. Not a failure.
 *     later: true,            // tool_end, optional: it goes on in the background, so what comes of it is not known
 *     blame: "push",          // tool_end, optional: what a call that failed has failed at: "tests", what it was to ship, or "" (see blameFor in rules.js)
 *     cancelled: true,        // tool_end, optional: the call was cut short and never answered. Not a failure.
 *     tokens: 1200,           // tokens spent by this step, when known
 *     out: 80,                // assistant_text only: roughly how many tokens were said to the user
 *     final: true,            // assistant_text only: the last word of a turn, a report back to the user
 *     from: "agent",          // prompt, optional: sent by another agent ("agent"), or by something in the background that has news ("task"), rather than typed by the user
 *     command: true,          // prompt, optional: a slash command
 *     queued: true,           // prompt, optional: typed while the agent was busy, delivered mid-turn
 *     interrupted: true,      // turn_end, optional: the user stopped the turn
 *     question: "Commit?",    // turn_end, optional: what the agent asked the user at the end of it (cut to QUESTION_MAX characters)
 *     card: "chat",           // waiting, optional: it waits at a card of the desktop app, about this (see cardKind in rules.js)
 *     helpers: 2,             // turn_end, live only: how many helpers are still at work in the background. Absent: not known.
 *     count: 1,               // helpers (live only): how many of them are still at work now
 *     jobs: [{ tool, target, kind }], // turn_end and jobs, live only: the commands and watches that still go on in the background. Absent: none
 *     serving: true,          // the same: a server was left on, which nobody waits for
 *     wakes: true,            // the same: it has planned to go on by itself later
 *     reason: "rate_limit",   // error, optional: the kind of API error
 *     contextUsed: 0.42,      // share of the context window in use (0..1), when known
 *     agentId: null,          // set for subagent events
 *     done: true,             // waiting, live only: the wait with this id is over (the user answered) though the call has not ended
 *     at: 1766400000000,      // live only: when the server received it (ms since 1970); the page turns it into t
 *     real: 31000             // added by finalize(): the real gap (ms) before this event, before squeezing
 *   }
 */

import { ASK_TOOLS, NOD_MS, PARTY_MS, SAD_MS, TALK_MIN_MS, askedIn, isTestRun, talkMs } from "./rules.js";

export const EVENT_TYPES = Object.freeze([
  "session_start", "prompt", "tool_start", "tool_end", "assistant_text",
  "subagent_start", "subagent_end", "waiting", "compact", "turn_end", "helpers", "error", "session_end",
]);

/*
 * Replay time. A real session is mostly waiting, so finalize() squeezes it,
 * by these rules:
 *
 *  1. Nothing is on screen for less than GAP_MIN. A pause shorter than that is
 *     either dropped (work that follows on directly) or stretched to it.
 *  2. The agent's own time (thinking, a tool running) passes as it was up to
 *     2 s, then each doubling adds a second, up to GAP_MAX. See squeeze().
 *  3. The user's time (before a prompt, an answer or a permission) is
 *     compressed harder, up to REST_MAX. See restGap().
 *  4. A tool call shows for at least TOOL_MIN.
 *  5. Reactions play in full: the next thing waits until the pet has finished
 *     talking (1.2 to 4 s), wincing at a failure (3 s), celebrating (4 s) or
 *     nodding at your no (2.5 s).
 *  6. Calls the model made in one reply run back to back, with no thinking
 *     shown between them, and calls made at once start (and, if they finished
 *     within GAP_MIN of each other, end) together.
 */

/** The shortest pause that is shown (ms). */
export const GAP_MIN = 500;
/** The longest a stretch of thinking or one tool call lasts in a replay. */
export const GAP_MAX = 6000;
/** A tool call stays on screen at least this long, however fast it really was, so its pose can be seen. */
export const TOOL_MIN = 1200;
/** Something said is given at least this long before the next thing happens (longer for a longer remark). */
export const TALK_MIN = TALK_MIN_MS;
/** Time the session spent waiting for the user (before a prompt or an answer) is compressed, up to this. */
export const REST_MAX = 12000;
const REST_KNEE = 3000;
const WORK_KNEE = 2000;

/**
 * How long a stretch of the agent's own time lasts in a replay. Up to two
 * seconds pass as they were; after that each doubling adds one second, so a
 * 30-second think still reads as longer than a 5-second one (6 s against 3.3 s)
 * without the replay being mostly waiting.
 */
export function squeeze(gap) {
  if (!(gap > WORK_KNEE)) return Math.max(0, gap || 0);
  return Math.min(GAP_MAX, Math.round(WORK_KNEE + 1000 * Math.log2(gap / WORK_KNEE)));
}

/**
 * How long a wait for the user lasts in a replay. Short waits pass as they
 * were; longer ones grow slowly (each doubling adds 1.5 s), so a five-minute
 * break still reads as longer than a thirty-second one without taking five minutes.
 */
export function restGap(gap) {
  if (gap <= REST_KNEE) return Math.max(GAP_MIN, gap);
  return Math.min(REST_MAX, Math.round(REST_KNEE + 1500 * Math.log2(gap / REST_KNEE)));
}

function hashText(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36) + text.length.toString(36);
}

/** A short, stable fingerprint of a tool call's input: equal inputs give equal keys. A call with no input has none. */
export function callKey(input) {
  if (!input || typeof input !== "object") return "";
  let text;
  try { text = JSON.stringify(input); } catch { return ""; }
  return text === "{}" || text === "[]" ? "" : hashText(text);
}

const RESULT_EDGE = 2000;

/**
 * A short fingerprint of what a tool call came back with, so that "the same
 * call gave the same answer again" can be told from "it is checking on
 * something that keeps changing". Digits are ignored (two runs of one failing
 * test differ only in their timings), and only the start and end of a long
 * answer are looked at.
 */
export function resultKey(content) {
  let text = "", other = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    for (const part of content) {
      if (typeof part === "string") text += part;
      else if (part && typeof part.text === "string") text += part.text;
      else if (part) {
        // A picture or a file: told apart by its size and a sample from its middle.
        const data = part.source && typeof part.source.data === "string" ? part.source.data : "";
        other += "[" + (part.type || "?") + ":" + data.length + ":" + data.slice(data.length >> 1, (data.length >> 1) + 64) + "]";
      }
    }
  } else return "";
  const long = text.length > RESULT_EDGE * 2;
  const edges = long ? text.slice(0, RESULT_EDGE) + text.slice(-RESULT_EDGE) : text;
  return hashText(edges.replace(/\d+/g, "#") + (long ? "|long|" : "|") + other);
}

/** Where a tool's input says what it acts on, most telling first: the file, the command, what is searched for. */
export const TARGET_KEYS = ["file_path", "notebook_path", "command", "pattern", "query", "url", "path", "description", "prompt", "skill", "subject"];

/** The one thing a tool call acts on: a file path, command, search pattern and so on, cut to `max` characters. */
export function targetOf(input, max = 200) {
  if (!input || typeof input !== "object") return "";
  for (const key of TARGET_KEYS) if (input[key] && typeof input[key] !== "object") return String(input[key]).slice(0, max);
  return "";
}

/** The same for a call of this tool: a question put to the user is about what it asks. */
export const targetFor = (tool, input) => (tool === "AskUserQuestion" ? askedIn(input) : targetOf(input));

/**
 * Turn a loose list of events into a playable timeline: drop malformed entries,
 * sort by time (stable), add session bookends, squeeze gaps (by the rules
 * above), rebase to t = 0. Returns new objects; the input is not modified.
 */
export function finalize(events) {
  const ev = events
    .filter(e => e && Number.isFinite(e.t) && EVENT_TYPES.includes(e.type))
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.t - b.e.t || a.i - b.i)
    .map(x => ({ ...x.e }));
  if (!ev.length) return [];
  if (ev[0].type !== "session_start") ev.unshift({ t: ev[0].t - 1000, type: "session_start" });
  if (ev[ev.length - 1].type !== "session_end") ev.push({ t: ev[ev.length - 1].t + 2000, type: "session_end" });

  let prev = ev[0].t, clock = 0;
  let hold = 0;       // when the reaction now on screen (talking, an oops, a party) is over
  let toolHold = 0;   // when the tool call now on screen has had its minimum time
  let before = ev[0]; // the main agent's previous event
  ev.forEach((e, i) => {
    const gap = Math.max(0, e.t - prev);
    prev = e.t;
    e.real = i ? gap : 0;
    if (i === 0) { e.t = 0; return; }
    if (e.agentId) { clock += squeeze(gap); e.t = clock; return; }   // a helper's own steps do not change what the pet shows

    const isStart = e.type === "tool_start", isEnd = e.type === "tool_end";
    const usersTime = (e.type === "prompt" && !e.queued) || (isEnd && ASK_TOOLS.includes(e.tool)) || (before.type === "waiting" && e.type !== "waiting");
    const sameReply = isStart && e.reply !== undefined && e.reply === before.reply && (before.type === "tool_start" || before.type === "tool_end");
    // Things that follow on at once, with nothing to show in between: results that landed together, and a turn that ended or failed there and then.
    const atOnce = gap < GAP_MIN && ((isEnd && before.type === "tool_end") || e.type === "turn_end" || e.type === "error");
    const together = sameReply || atOnce;
    let at = clock + (usersTime ? restGap(gap) : together ? 0 : Math.max(GAP_MIN, squeeze(gap)));
    const least = Math.max(hold, sameReply ? 0 : toolHold);
    if (at < least) at = least;
    else if (hold >= Math.max(clock, toolHold) && at - hold < GAP_MIN) at = hold;   // just after a reaction ends: no sliver of something else
    clock = at;
    e.t = clock;

    if (isStart) toolHold = clock + TOOL_MIN;
    else if (e.type === "assistant_text" && e.out > 0) hold = Math.max(hold, clock + talkMs(e.out));
    else if (isEnd && e.rejected && !ASK_TOOLS.includes(e.tool)) hold = Math.max(hold, clock + NOD_MS);
    else if (isEnd && !e.cancelled && !e.later && !ASK_TOOLS.includes(e.tool)) {
      if (e.ok === false) hold = Math.max(hold, clock + SAD_MS);
      else if (e.ships || isTestRun(e.tool, e.target, e.kind)) hold = Math.max(hold, clock + PARTY_MS);
    }
    before = e;
  });
  return ev;
}
