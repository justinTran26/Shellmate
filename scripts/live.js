/**
 * Live mode's side of the local server: takes hook posts from Claude Code,
 * turns them into normalized events (src/live.js) and streams those to the
 * page. Standard library only. serve.js hands it any request for the paths in
 * LIVE_PATHS; everything else is still the read-only file server.
 *
 * This is a security boundary, because what arrives here is what a session is
 * doing, and what leaves can answer a permission prompt. So:
 *
 *   - Only this machine. The server listens on 127.0.0.1, and a request from
 *     any other address is refused here as well.
 *   - Only its own name. The Host header must be this server's own address, so
 *     a web page elsewhere cannot reach it under a made-up host name.
 *   - Hook posts must carry the secret made at install time, and must not come
 *     from a browser (no Origin header): a web page cannot feed the pet.
 *   - The page needs a key too, new each time the server starts. It is never
 *     handed out here: it is in the link `npm start` prints, so another program
 *     on this machine cannot ask for it. No response can be read from another site.
 *   - An answer must come from the page (its own Origin) and name the one
 *     pending question it is for, by an id that only the stream carried.
 *   - It never decides anything. With no page listening, no click, or no click
 *     in time, a hook gets an empty reply and Claude Code asks in its own way.
 *   - Nothing is written to disk, and nothing is kept in memory beyond the
 *     short events of the sessions on the dashboard.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { HookMapper, USAGE_EVENTS, describeAsk, permissionResponse, projectName, questionResponse } from "../src/live.js";
import { inferContextLimit } from "../src/parser.js";
import { ANSWER_SECONDS_MAX, ASK_PATH, HOOK_PATH, SECRET_HEADER, readSecret } from "./hooks.js";
import { createUsageReader } from "./usage.js";

export const HELLO_PATH = "/live/hello";
export const EVENTS_PATH = "/live/events";
export const ANSWER_PATH = "/live/answer";
/** The header the page sends its key in. (The stream takes it in the address: a browser cannot add headers there.) */
export const KEY_HEADER = "X-Shellmate-Key";
export const LIVE_PATHS = Object.freeze([HOOK_PATH, ASK_PATH, HELLO_PATH, EVENTS_PATH, ANSWER_PATH]);

/** A hook post can carry a whole file (what a tool read or wrote). Larger than this is refused. */
export const MAX_HOOK_BYTES = 64 * 1024 * 1024;
export const MAX_ANSWER_BYTES = 16 * 1024;
/** How long a permission prompt or a question is held for a click on the page before Claude Code is left to ask itself. */
export const ANSWER_SECONDS = 60;
/** Events of each session kept for a page that opens late. */
export const BACKLOG = 2000;
/** The most sessions followed at once, each by a pet of its own. */
export const MAX_SESSIONS = 12;
/** A session that has ended is let go after this long: time to see its pet fall asleep. */
export const OVER_MS = 60 * 1000;
/** One that has said nothing for this long is let go too, ended or not (a closed terminal says nothing). It is back with its next move. */
export const QUIET_MS = 2 * 60 * 60 * 1000;
/** When there is no room for another, only a session quiet for this long makes way. */
export const STALE_MS = 10 * 60 * 1000;
export const MAX_STREAMS = 8;
export const MAX_PENDING = 8;
const USAGE_DELAY_MS = 300;       // the transcript is written a little after the event it records
const USAGE_LATE_MS = 2500;       // and the end of a turn later still
const PING_MS = 20000;

/** Hook events that show a session is doing something, and so give it a pet. */
const ACTIVE = Object.freeze(["UserPromptSubmit", "PreToolUse", "PermissionRequest", "PostToolUse", "PostToolUseFailure"]);

/** Whether a connection comes from this machine. */
export function isLoopback(address) {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

/** Whether a Host header names this server: its loopback address or "localhost", with its own port. */
export function isOwnHost(host, port) {
  return host === "127.0.0.1:" + port || host === "localhost:" + port;
}

/** Compare two secrets without the time it takes giving anything away. */
export function sameSecret(given, secret) {
  if (typeof given !== "string" || typeof secret !== "string" || !secret) return false;
  const digest = text => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(given), digest(secret));
}

/** Reads SHELLMATE_ANSWER_SECONDS: unset gives the default, 0 turns answering off, and nothing above the maximum is accepted. */
export function parseAnswerSeconds(value, fallback = ANSWER_SECONDS) {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  const text = String(value).trim();
  const seconds = /^\d{1,4}$/.test(text) ? Number(text) : NaN;
  if (!(seconds >= 0 && seconds <= ANSWER_SECONDS_MAX)) throw new Error(`SHELLMATE_ANSWER_SECONDS must be a whole number from 0 to ${ANSWER_SECONDS_MAX}, got "${text}".`);
  return seconds;
}

/** Read a request body as text, up to `max` bytes. */
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > max) { chunks.length = 0; reject(Object.assign(new Error("too large"), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * @param {object} [options]
 * @param {() => string|null} [options.secret] reads the install's secret; null when live mode is not installed
 * @param {number} [options.answerSeconds] how long a question is held for the page; 0 never holds one
 * @param {object} [options.usage] reads token counts (see usage.js); `false` for none
 * @param {object} [options.headers] sent with every response
 * @param {() => number} [options.now]
 * @returns {{ key: string, handle(req, res): boolean, close(): void }} key: what the page has to show to listen or
 *   answer; handle: true when the request was one of LIVE_PATHS and has been dealt with
 */
export function createLive({ secret = readSecret, answerSeconds = ANSWER_SECONDS, usage = createUsageReader(), headers = {}, now = Date.now } = {}) {
  const answerMs = Math.max(0, Math.min(ANSWER_SECONDS_MAX, answerSeconds)) * 1000;
  const key = randomBytes(16).toString("hex");   // lets the page, and only the page, listen and answer: see the top of this file
  const streams = new Set();                     // { res, answer }
  const pending = new Map();                     // ask id -> a hook request being held for an answer
  const sessions = new Map();                    // Claude Code's session id -> what is known of it, oldest first
  let closed = false;

  /* ---- the secret: read when needed, and again (at most once a second) if a post does not match, in case it was reinstalled ---- */
  let known = null, lookedAt = -Infinity;
  const currentSecret = again => {
    if (!known || (again && now() - lookedAt > 1000)) { known = secret(); lookedAt = now(); }
    return known;
  };
  const authorised = given => sameSecret(given, currentSecret(false)) || sameSecret(given, currentSecret(true));

  /* ---- replies ---- */
  const send = (res, status, body = "", type = "text/plain; charset=utf-8", extra = {}) => {
    if (res.writableEnded || res.destroyed) return;
    const data = Buffer.from(body);
    res.writeHead(status, { ...headers, ...(data.length && { "Content-Type": type }), "Content-Length": data.length, ...extra });
    res.end(data);
  };
  const sendJson = (res, status, value) => send(res, status, JSON.stringify(value), "application/json; charset=utf-8");
  /** To Claude Code, an empty 200 means "the hook ran and has nothing to say": the session carries on as it would have. */
  const nothing = res => send(res, 200);

  /* ---- the stream to the page ---- */
  const write = (stream, name, data) => { stream.res.write("event: " + name + "\ndata: " + JSON.stringify(data) + "\n\n"); };
  const broadcast = (name, data, onlyAnswering = false) => { for (const s of streams) if (!onlyAnswering || s.answer) write(s, name, data); };
  const answering = () => answerMs > 0 && [...streams].some(s => s.answer);
  const ping = setInterval(() => { sweep(); for (const s of streams) s.res.write(": ping\n\n"); }, PING_MS);
  ping.unref();

  /** Every message about a session carries `s`, its name on the page. */
  function emit(session, events) {
    for (const e of events) {
      e.at = now();
      e.s = session.s;
      session.backlog.push(e);
      broadcast("e", e);
    }
    if (session.backlog.length > BACKLOG) session.backlog = session.backlog.slice(-BACKLOG);
  }

  const windowOf = session => session.mapper.contextWindow || inferContextLimit(session.fullest);
  const introduce = session => ({ s: session.s, project: session.project, window: windowOf(session) });
  const current = session => sessions.get(session.id) === session;

  /* ---- the sessions: each is followed from the first thing it is seen to do ---- */

  /** Let a session go: a question of its that is still held goes back to Claude Code. `back`: it starts afresh in a moment. */
  function drop(session, back = false) {
    if (!current(session)) return;
    for (const held of [...pending.values()]) if (held.session === session) settle(held.id, "passed");
    clearTimeout(session.timer);
    if (usage && session.path) usage.forget(session.path);
    sessions.delete(session.id);
    if (!back) broadcast("gone", { s: session.s });
  }

  const holding = session => [...pending.values()].some(held => held.session === session);

  /** Let go of the sessions that are over, or have said nothing for hours. */
  function sweep() {
    for (const session of [...sessions.values()]) {
      emit(session, session.mapper.tidy(now()));   // helpers that were never heard to stop
      const quiet = now() - session.lastSeen;
      if (quiet > QUIET_MS || (session.over && quiet > OVER_MS)) drop(session);
    }
  }

  /** Make room for one more, if that can be done without taking a pet from a session that is in use. */
  function makeRoom() {
    if (sessions.size < MAX_SESSIONS) return true;
    const idle = [...sessions.values()].filter(session => !holding(session) && (session.over || now() - session.lastSeen > STALE_MS));
    const rank = session => (session.over ? 0 : 1);
    idle.sort((a, b) => rank(a) - rank(b) || a.lastSeen - b.lastSeen);
    if (!idle.length) return false;
    drop(idle[0]);
    return true;
  }

  /** The session a post belongs to, or null when it is not followed and this post is no reason to start. */
  function follow(sessionId, hookEvent, cwd) {
    sweep();
    const known = sessions.get(sessionId), active = ACTIVE.includes(hookEvent);
    if (known && !(known.over && active)) { known.lastSeen = now(); return known; }
    if (!active) return null;
    if (known) drop(known, true);   // it had ended and is back at work (resumed): a fresh start
    if (!makeRoom()) return null;
    const session = {
      id: sessionId, s: createHash("sha256").update(sessionId).digest("hex").slice(0, 16),   // the page has no use for the real id
      project: projectName(cwd), mapper: new HookMapper(), backlog: [], lastSeen: now(), over: false,
      spent: 0, context: 0, fullest: 0, window: 0, timer: null, path: "",
    };
    sessions.set(sessionId, session);
    broadcast("session", introduce(session));
    emit(session, [{ type: "session_start" }]);
    return session;
  }

  /* ---- tokens: read from the transcript a moment after the event, never inside the request ---- */
  function readUsageSoon(session, path, delay) {
    if (!usage || typeof path !== "string" || session.timer) return;
    session.path = path;
    session.timer = setTimeout(async () => {
      session.timer = null;
      const totals = await usage.read(path);
      if (!current(session) || closed) { if (!closed) usage.forget(path); return; }
      if (!totals) return;
      const tokens = totals.spent - session.spent;
      if (tokens <= 0 && totals.context === session.context) return;
      session.spent = totals.spent; session.context = totals.context; session.fullest = Math.max(session.fullest, totals.context);
      const window = windowOf(session);
      if (window !== session.window) { session.window = window; broadcast("info", { s: session.s, window }); }
      emit(session, [{ type: "assistant_text", out: 0, ...(tokens > 0 && { tokens }), ...(totals.context > 0 && { contextUsed: Math.min(1, totals.context / window) }) }]);
    }, delay);
    session.timer.unref();
  }

  /* ---- a hook post ---- */
  function onHook(path, payload, res) {
    const name = payload && payload.hook_event_name, sessionId = payload && payload.session_id;
    const session = typeof name === "string" && typeof sessionId === "string" && sessionId ? follow(sessionId, name, payload.cwd) : null;
    if (!session) { nothing(res); return; }
    const { events, waitId } = session.mapper.map(payload, now());
    emit(session, events);
    if (name === "SessionEnd") session.over = true;
    if (USAGE_EVENTS.includes(name) && !payload.agent_id) readUsageSoon(session, payload.transcript_path, name === "Stop" ? USAGE_LATE_MS : USAGE_DELAY_MS);

    // Only the answerable posts are ever held, and only while a page that asked to answer is listening.
    const ask = path === ASK_PATH && waitId !== undefined ? describeAsk(payload) : null;
    if (!ask || !answering() || pending.size >= MAX_PENDING) { nothing(res); return; }
    const id = randomBytes(16).toString("hex");
    const held = { id, session, waitId, ask, input: payload.tool_input, res, shown: { id, s: session.s, until: now() + answerMs, ...ask } };
    held.timer = setTimeout(() => settle(id, "expired"), answerMs);
    pending.set(id, held);
    // Claude Code hanging up first means the user answered there.
    res.on("close", () => { if (pending.get(id) === held) settle(id, "elsewhere"); });
    broadcast("ask", held.shown, true);
  }

  /**
   * Finish a held request. `body` is the hook response; without one the reply
   * is empty and Claude Code asks the user itself.
   * @param {"allow"|"deny"|"answered"|"passed"|"expired"|"elsewhere"} outcome
   */
  function settle(id, outcome, body) {
    const held = pending.get(id);
    if (!held) return false;
    pending.delete(id);
    clearTimeout(held.timer);
    if (body) sendJson(held.res, 200, body); else nothing(held.res);
    if (current(held.session) && outcome !== "passed" && outcome !== "expired") emit(held.session, held.session.mapper.settle(held.waitId, outcome));
    broadcast("ask_done", { id, outcome }, true);
    return true;
  }

  /* ---- an answer from the page ---- */
  function onAnswer(body, res) {
    const held = body && typeof body.id === "string" ? pending.get(body.id) : null;
    if (!held) { sendJson(res, 404, { error: "That question is no longer waiting for an answer." }); return; }
    let outcome = "", reply;
    if (body.action === "pass") outcome = "passed";
    else if (held.ask.kind === "permission" && body.action === "deny") { outcome = "deny"; reply = permissionResponse("deny"); }
    else if (held.ask.kind === "permission" && body.action === "allow" && held.ask.complete) { outcome = "allow"; reply = permissionResponse("allow"); }
    else if (held.ask.kind === "question" && body.action === "answer") { reply = questionResponse(held.input, body.picks); outcome = reply ? "answered" : ""; }
    if (!outcome) { sendJson(res, 400, { error: "That is not an answer to this question." }); return; }
    settle(held.id, outcome, reply);
    send(res, 204);
  }

  function handle(req, res) {
    const url = String(req.url || ""), path = url.split("?", 1)[0];
    if (!LIVE_PATHS.includes(path)) return false;
    const host = req.headers.host, origin = req.headers.origin, site = req.headers["sec-fetch-site"];
    if (closed) { send(res, 503, "Shutting down\n"); return true; }
    if (!isLoopback(req.socket.remoteAddress) || !isOwnHost(host, req.socket.localPort)) { send(res, 403, "Forbidden\n"); return true; }
    const fromPage = origin === "http://" + host;
    const json = /^application\/json\b/i.test(String(req.headers["content-type"] || ""));

    if (path === HOOK_PATH || path === ASK_PATH) {
      if (req.method !== "POST") { send(res, 405, "Method not allowed\n", undefined, { Allow: "POST", Connection: "close" }); return true; }
      if (origin !== undefined) { send(res, 403, "Forbidden\n"); return true; }   // a browser; Claude Code is not one
      if (!authorised(req.headers[SECRET_HEADER.toLowerCase()])) { send(res, 401, "Wrong or missing secret\n"); return true; }
      if (!json) { send(res, 415, "Expected JSON\n"); return true; }
      readBody(req, MAX_HOOK_BYTES).then(text => {
        let payload;
        try { payload = JSON.parse(text); } catch { send(res, 400, "Not JSON\n"); return; }
        onHook(path, payload, res);
      }, err => send(res, err.status || 400, "Bad request\n", undefined, { Connection: "close" }));
      return true;
    }

    // The rest is for the page. A request a browser marks as coming from another site is refused.
    if ((origin !== undefined && !fromPage) || (site !== undefined && site !== "same-origin")) { send(res, 403, "Forbidden\n"); return true; }

    if (path === HELLO_PATH) {
      if (req.method !== "GET") { send(res, 405, "Method not allowed\n", undefined, { Allow: "GET", Connection: "close" }); return true; }
      if (!sameSecret(req.headers[KEY_HEADER.toLowerCase()], key)) { send(res, 401, "Wrong or missing key\n"); return true; }
      sendJson(res, 200, { installed: Boolean(currentSecret(true)), answerSeconds: answerMs / 1000 });
      return true;
    }

    if (path === EVENTS_PATH) {
      if (req.method !== "GET") { send(res, 405, "Method not allowed\n", undefined, { Allow: "GET", Connection: "close" }); return true; }
      const params = new URLSearchParams(url.slice(path.length + 1));
      if (!sameSecret(params.get("key") || "", key)) { send(res, 403, "Forbidden\n"); return true; }
      if (streams.size >= MAX_STREAMS) { send(res, 503, "Too many pages are listening\n"); return true; }
      res.writeHead(200, { ...headers, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      const stream = { res, answer: answerMs > 0 && params.get("answer") === "1" };
      streams.add(stream);
      write(stream, "hello", { installed: Boolean(currentSecret(false)), answerSeconds: stream.answer ? answerMs / 1000 : 0 });
      sweep();
      for (const session of sessions.values()) {
        write(stream, "session", introduce(session));
        for (const e of session.backlog) write(stream, "e", e);
      }
      if (stream.answer) for (const held of pending.values()) write(stream, "ask", held.shown);
      write(stream, "ready", {});   // that was everything so far
      res.on("close", () => {
        streams.delete(stream);
        // The last page that could answer has gone: nobody is left to click, so Claude Code asks instead.
        if (stream.answer && !answering()) for (const id of [...pending.keys()]) settle(id, "passed");
      });
      return true;
    }

    // ANSWER_PATH: only the page itself may answer, so here the Origin is required, not just allowed.
    if (req.method !== "POST") { send(res, 405, "Method not allowed\n", undefined, { Allow: "POST", Connection: "close" }); return true; }
    if (!fromPage) { send(res, 403, "Forbidden\n"); return true; }
    // An Origin header is proof only against other web pages: a program can write any it likes. The key is what stops those.
    if (!sameSecret(req.headers[KEY_HEADER.toLowerCase()], key)) { send(res, 401, "Wrong or missing key\n"); return true; }
    if (!json) { send(res, 415, "Expected JSON\n"); return true; }
    readBody(req, MAX_ANSWER_BYTES).then(text => {
      let body;
      try { body = JSON.parse(text); } catch { send(res, 400, "Not JSON\n"); return; }
      onAnswer(body, res);
    }, err => send(res, err.status || 400, "Bad request\n", undefined, { Connection: "close" }));
    return true;
  }

  /** Stop: every held question is handed back unanswered, and every page is let go. */
  function close() {
    if (closed) return;
    for (const id of [...pending.keys()]) settle(id, "passed");
    closed = true;
    clearInterval(ping);
    for (const session of sessions.values()) clearTimeout(session.timer);
    for (const s of streams) s.res.end();
    streams.clear();
  }

  return { key, handle, close };
}
