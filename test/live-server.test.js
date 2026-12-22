import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { after, before, test } from "node:test";
import { ASK_PATH, HOOK_PATH, SECRET_HEADER } from "../scripts/hooks.js";
import { ANSWER_PATH, ANSWER_SECONDS, EVENTS_PATH, HELLO_PATH, KEY_HEADER, MAX_SESSIONS, OVER_MS, QUIET_MS, STALE_MS, createLive, isLoopback, isOwnHost, parseAnswerSeconds, sameSecret } from "../scripts/live.js";
import { HOST, start } from "../scripts/serve.js";

const SECRET = "5".repeat(64);
/** How long a question is held in these tests, in seconds: long enough to click, short enough to wait out. */
const HOLD = 0.4;

/** One server shared by the tests of the checks, which do not care what session is being followed. */
let server, port, shared;
before(async () => {
  server = await start({ port: 0, live: { secret: () => SECRET, answerSeconds: HOLD, usage: false } });
  port = server.address().port;
  shared = client(port, server.liveKey);
});
after(() => new Promise(done => server.close(done)));

/** One request to the server on port `at`, with exactly the headers given (plus Host, unless one is given). `body` is sent as it is. */
function call(at, method, path, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(body);
    const req = httpRequest({ host: HOST, port: at, method, path, headers: { ...(data && { "Content-Length": data.length }), ...headers } }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end(data || undefined);
  });
}

const post = (hook_event_name, extra = {}, session = "s1") => ({ session_id: session, cwd: "/home/someone/demo", hook_event_name, ...extra });
const permission = (command, session) => post("PermissionRequest", { tool_name: "Bash", tool_input: { command } }, session);
const QUESTIONS = { questions: [{ question: "Which colour?", header: "Colour", options: [{ label: "Teal" }, { label: "Coral" }], multiSelect: false }] };

/**
 * Listen to the live stream as the page does. `next(name)` resolves with the
 * data of the next message of that name (messages are kept until asked for).
 */
function openStream(at, key, answer) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: HOST, port: at, path: `${EVENTS_PATH}?key=${key}${answer ? "&answer=1" : ""}`, headers: { "Sec-Fetch-Site": "same-origin" } }, res => {
      if (res.statusCode !== 200) { reject(new Error("stream refused: " + res.statusCode)); return; }
      const got = [], waiting = [];
      let buffer = "";
      const deliver = () => {
        for (let w = 0; w < waiting.length; w++) {
          const i = got.findIndex(m => m.name === waiting[w].name);
          if (i < 0) continue;
          waiting.splice(w--, 1)[0].resolve(got.splice(i, 1)[0].data);
        }
      };
      res.setEncoding("utf8");
      res.on("data", chunk => {
        buffer += chunk;
        for (let cut = buffer.indexOf("\n\n"); cut >= 0; cut = buffer.indexOf("\n\n")) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const name = /^event: (.*)$/m.exec(block), data = /^data: (.*)$/m.exec(block);
          if (name && data) got.push({ name: name[1], data: JSON.parse(data[1]) });
        }
        deliver();
      });
      resolve({
        type: res.headers["content-type"],
        next(name, ms = 3000) {
          return new Promise((done, fail) => {
            const timer = setTimeout(() => fail(new Error("no \"" + name + "\" message on the stream")), ms);
            waiting.push({ name, resolve: data => { clearTimeout(timer); done(data); } });
            deliver();
          });
        },
        /** Every message of that name not yet taken with next(). */
        seen: name => got.filter(m => m.name === name).map(m => m.data),
        close() { req.destroy(); return new Promise(done => setTimeout(done, 30)); },
      });
    });
    req.on("error", reject);
    req.end();
  });
}

/** The requests Claude Code and the page make, bound to the server on port `at`. `key` is the one in the link npm start prints. */
function client(at, key) {
  const origin = `http://${HOST}:${at}`;
  const api = {
    origin, key,
    call: (method, path, options) => call(at, method, path, options),
    /** A hook post as Claude Code makes it: JSON, the secret, and no Origin. `raw` sends the text as it is. */
    hook: (payload, { path = HOOK_PATH, secret = SECRET, headers = {}, raw = false } = {}) => call(at, "POST", path, {
      headers: { "Content-Type": "application/json", ...(secret !== null && { [SECRET_HEADER]: secret }), ...headers }, body: raw ? payload : JSON.stringify(payload) }),
    /** What the page does first: check in, with its key. */
    async hello() {
      const res = await call(at, "GET", HELLO_PATH, { headers: { [KEY_HEADER]: key } });
      assert.equal(res.status, 200);
      return JSON.parse(res.body);
    },
    listen: ({ answer = false } = {}) => openStream(at, key, answer),
    /** A click on the page. */
    answer: (body, headers = { Origin: origin, "Sec-Fetch-Site": "same-origin" }, raw = false) =>
      call(at, "POST", ANSWER_PATH, { headers: { "Content-Type": "application/json", [KEY_HEADER]: key, ...headers }, body: raw ? body : JSON.stringify(body) }),
  };
  return api;
}

/** A server of its own for one test, so that which session is being followed starts from nothing. */
async function serve(t, live = {}) {
  const own = await start({ port: 0, live: { secret: () => SECRET, answerSeconds: HOLD, usage: false, ...live } });
  t.after(() => new Promise(done => own.close(done)));
  return client(own.address().port, own.liveKey);
}

/* ---- the checks ---- */

test("loopback only: the server binds to this machine, and the check stands by itself too", () => {
  assert.equal(server.address().address, "127.0.0.1");
  for (const local of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) assert.equal(isLoopback(local), true, local);
  for (const other of ["192.168.1.20", "10.0.0.5", "::ffff:192.168.1.20", "0.0.0.0", "fe80::1", "127.0.0.1.example.test", "", undefined]) assert.equal(isLoopback(other), false, String(other));

  // A request that somehow arrived from another machine is refused before anything else is looked at.
  const live = createLive({ secret: () => SECRET, usage: false });
  const reply = {};
  const res = { writableEnded: false, destroyed: false, writeHead(status) { reply.status = status; }, end() { this.writableEnded = true; } };
  const req = { url: HOOK_PATH, method: "POST", headers: { host: "127.0.0.1:4173", "content-type": "application/json", [SECRET_HEADER.toLowerCase()]: SECRET },
    socket: { remoteAddress: "192.168.1.20", localPort: 4173 } };
  assert.equal(live.handle(req, res), true);
  assert.equal(reply.status, 403);
  assert.equal(live.handle({ ...req, url: "/index.html" }, res), false, "anything else is left to the file server");
  live.close();
});

test("the Host header must be the server's own", async () => {
  const { call, hook, answer } = shared;
  assert.equal(isOwnHost("127.0.0.1:4173", 4173), true);
  assert.equal(isOwnHost("localhost:4173", 4173), true);
  for (const host of ["evil.example", "evil.example:4173", "127.0.0.1", "127.0.0.1:80", "localhost", "127.0.0.1.evil.example:4173", "[::1]:4173", "", undefined]) assert.equal(isOwnHost(host, 4173), false, String(host));

  for (const Host of ["evil.example", `evil.example:${port}`, `127.0.0.1:${port + 1}`, "127.0.0.1"]) {
    assert.equal((await hook(post("UserPromptSubmit"), { headers: { Host } })).status, 403, Host);
    assert.equal((await call("GET", HELLO_PATH, { headers: { Host } })).status, 403, Host);
    assert.equal((await call("GET", EVENTS_PATH + "?key=x", { headers: { Host } })).status, 403, Host);
    assert.equal((await answer({ id: "x", action: "pass" }, { Host, Origin: "http://" + Host })).status, 403, Host);
  }
  assert.equal((await hook(post("UserPromptSubmit"), { headers: { Host: `localhost:${port}` } })).status, 200);
});

test("a hook post needs the secret", async () => {
  const { hook } = shared;
  assert.equal(sameSecret(SECRET, SECRET), true);
  for (const wrong of ["", "5".repeat(63), "5".repeat(65), SECRET.toUpperCase() + "x", undefined, null, 5]) assert.equal(sameSecret(wrong, SECRET), false, String(wrong));
  assert.equal(sameSecret("", ""), false, "no secret set means nothing matches");
  assert.equal(sameSecret("x", null), false);

  assert.equal((await hook(post("UserPromptSubmit"), { secret: null })).status, 401);
  assert.equal((await hook(post("UserPromptSubmit"), { secret: "6".repeat(64) })).status, 401);
  assert.equal((await hook(post("UserPromptSubmit"), { secret: "" })).status, 401);
  assert.equal((await hook(post("UserPromptSubmit"), { path: ASK_PATH, secret: null })).status, 401);
  const ok = await hook(post("UserPromptSubmit"));
  assert.equal(ok.status, 200);
  assert.equal(ok.body, "", "an empty reply: the hook has nothing to say");
});

test("with live mode not installed there is no secret, and every post is refused", async t => {
  const { hook, hello } = await serve(t, { secret: () => null });
  assert.equal((await hook(post("UserPromptSubmit"))).status, 401);
  assert.equal((await hook(post("UserPromptSubmit"), { secret: "" })).status, 401);
  assert.equal((await hello()).installed, false);
  assert.equal((await shared.hello()).installed, true);
});

test("a hook post from a browser is refused, whatever else it carries", async () => {
  const { call, hook, origin } = shared;
  for (const Origin of ["https://evil.example", "null", origin, `http://localhost:${port}`]) {
    assert.equal((await hook(post("UserPromptSubmit"), { headers: { Origin } })).status, 403, Origin);
  }
  // A page elsewhere cannot send the secret's header without asking first, and the answer to asking is no.
  const preflight = await call("OPTIONS", HOOK_PATH, { headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-shellmate-secret" } });
  assert.equal(preflight.status, 405);
  assert.equal(preflight.headers["access-control-allow-origin"], undefined);
});

test("a hook post must be JSON, sent with POST", async () => {
  const { call, hook } = shared;
  for (const method of ["GET", "PUT", "DELETE", "HEAD"]) {
    const res = await call(method, HOOK_PATH, { headers: { [SECRET_HEADER]: SECRET } });
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.allow, "POST", method);
  }
  assert.equal((await call("POST", HOOK_PATH, { headers: { [SECRET_HEADER]: SECRET, "Content-Type": "text/plain" }, body: "{}" })).status, 415);
  assert.equal((await call("POST", HOOK_PATH, { headers: { [SECRET_HEADER]: SECRET }, body: "{}" })).status, 415);
  assert.equal((await hook("{ not json", { raw: true })).status, 400);
  for (const odd of [[], "text", 7, null, {}, { hook_event_name: "Stop" }, { session_id: "s1" }, post("SomethingNew")]) {
    const res = await hook(odd);
    assert.equal(res.status, 200, JSON.stringify(odd));
    assert.equal(res.body, "", "nothing it does not understand ever becomes a decision");
  }
});

test("no response can be read from another site, and none allows it", async () => {
  const { call, origin } = shared;
  for (const [method, path, options] of [
    ["GET", HELLO_PATH, {}], ["GET", EVENTS_PATH, {}], ["POST", HOOK_PATH, {}], ["POST", ANSWER_PATH, { headers: { Origin: origin } }], ["OPTIONS", ANSWER_PATH, {}], ["OPTIONS", EVENTS_PATH, {}],
  ]) {
    const res = await call(method, path, options);
    assert.equal(res.headers["access-control-allow-origin"], undefined, path);
    assert.equal(res.headers["cross-origin-resource-policy"], "same-origin", path);
    assert.equal(res.headers["x-content-type-options"], "nosniff", path);
    assert.equal(res.headers["cache-control"], "no-store", path);
  }
});

test("the stream opens only for the page: the right key, and not from another site", async () => {
  const { call, key, listen } = shared;
  assert.match(key, /^[0-9a-f]{32}$/);
  assert.equal((await call("GET", EVENTS_PATH)).status, 403);
  assert.equal((await call("GET", EVENTS_PATH + "?key=" + "0".repeat(32))).status, 403);
  assert.equal((await call("GET", `${EVENTS_PATH}?key=${key}`, { headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await call("GET", `${EVENTS_PATH}?key=${key}`, { headers: { "Sec-Fetch-Site": "cross-site" } })).status, 403);
  assert.equal((await call("GET", `${EVENTS_PATH}?key=${key}`, { headers: { "Sec-Fetch-Site": "same-site" } })).status, 403);
  assert.equal((await call("GET", HELLO_PATH, { headers: { [KEY_HEADER]: key, Origin: "https://evil.example" } })).status, 403);
  assert.equal((await call("GET", HELLO_PATH, { headers: { [KEY_HEADER]: key, "Sec-Fetch-Site": "cross-site" } })).status, 403);
  assert.equal((await call("POST", EVENTS_PATH + "?key=" + key)).status, 405);
  assert.equal((await call("POST", HELLO_PATH)).status, 405);
  const stream = await listen();
  assert.match(stream.type, /^text\/event-stream/);
  assert.equal((await stream.next("hello")).installed, true);
  await stream.close();
});

test("another program on this machine gets nowhere without the key, whatever headers it makes up", async t => {
  const { call, hook, listen, answer, hello, key, origin } = await serve(t);
  const asThePage = { Origin: origin, "Sec-Fetch-Site": "same-origin" };
  // It is not given the key, by the check-in or by any file the server has, and cannot do without it.
  for (const headers of [{}, asThePage, { ...asThePage, [KEY_HEADER]: "" }, { ...asThePage, [KEY_HEADER]: "0".repeat(32) }]) {
    const res = await call("GET", HELLO_PATH, { headers });
    assert.equal(res.status, 401);
    assert.ok(!res.body.includes(key));
    assert.equal((await call("GET", EVENTS_PATH + "?answer=1&key=" + (headers[KEY_HEADER] || ""), { headers })).status, 403);
  }
  assert.ok(!JSON.stringify(await hello()).includes(key));
  for (const path of ["/", "/src/main.js"]) assert.ok(!(await call("GET", path)).body.includes(key), path);
  // So with no page open it cannot volunteer to answer: the request goes straight back to Claude Code.
  await hook(post("UserPromptSubmit"));
  assert.equal((await hook(permission("git push"), { path: ASK_PATH })).body, "");
  // Even one that knew the id of an open request could not answer it.
  const page = await listen({ answer: true });
  await page.next("hello");
  const pendingReply = hook(permission("git push"), { path: ASK_PATH });
  const ask = await page.next("ask");
  for (const wrong of ["", "0".repeat(32)]) assert.equal((await answer({ id: ask.id, action: "allow" }, { ...asThePage, [KEY_HEADER]: wrong })).status, 401);
  assert.equal((await answer({ id: ask.id, action: "deny" })).status, 204);
  assert.equal(JSON.parse((await pendingReply).body).hookSpecificOutput.decision.behavior, "deny");
  await page.close();
});

test("the key is new for every server", async t => {
  const one = await serve(t), two = await serve(t);
  assert.notEqual(one.key, two.key);
});

test("the file server is as it was: live paths are exact, and files are still read-only", async () => {
  const { call, hook } = shared;
  for (const path of ["/hook/", "/hook/ask/", "/hook/other", "/live", "/live/", "/live/events/x", "/Hook", "/live/secret"]) {
    assert.equal((await call("GET", path)).status, 404, path);
    assert.equal((await hook(post("Stop"), { path })).status, 405, path);
  }
  assert.equal((await call("GET", "/")).status, 200);
  assert.equal((await call("POST", "/index.html", { body: "x" })).status, 405);
});

/* ---- watching ---- */

test("hook posts reach the page as normalized events, in order, stamped with the time", async t => {
  const { hook, listen } = await serve(t);
  const stream = await listen();
  await stream.next("hello");
  const began = Date.now();
  await hook(post("UserPromptSubmit", { prompt: "please run the tests" }, "watch-1"));
  assert.equal((await stream.next("session")).project, "demo", "a new session starts with a fresh pet");
  assert.equal((await stream.next("e")).type, "session_start");
  assert.equal((await stream.next("e")).type, "prompt");
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "npm test" }, tool_use_id: "t1" }, "watch-1"));
  const started = await stream.next("e");
  assert.deepEqual({ type: started.type, tool: started.tool, target: started.target, kind: started.kind }, { type: "tool_start", tool: "Bash", target: "npm test", kind: "test" });
  assert.ok(started.at >= began && started.at <= Date.now());
  await hook(post("PostToolUse", { tool_name: "Bash", tool_input: { command: "npm test" }, tool_use_id: "t1", tool_response: { stdout: "# pass 3\n# fail 0", stderr: "" } }, "watch-1"));
  const ended = await stream.next("e");
  assert.deepEqual({ type: ended.type, id: ended.id, ok: ended.ok }, { type: "tool_end", id: started.id, ok: true });
  await hook(post("Stop", { last_assistant_message: "All three tests pass." }, "watch-1"));
  assert.deepEqual((await stream.next("e")).type, "assistant_text");
  assert.equal((await stream.next("e")).type, "turn_end");
  assert.ok(!JSON.stringify(stream.seen("e")).includes("please run the tests"), "the prompt's text is not passed on");

  // A page that opens late is sent the session so far.
  const late = await listen();
  await late.next("hello");
  const types = [];
  for (let i = 0; i < 6; i++) types.push((await late.next("e")).type);
  assert.deepEqual(types, ["session_start", "prompt", "tool_start", "tool_end", "assistant_text", "turn_end"]);
  await stream.close();
  await late.close();
});

test("every session has a pet of its own, and its events carry its name", async t => {
  const { hook, listen } = await serve(t);
  const stream = await listen();
  await stream.next("ready");
  await hook(post("UserPromptSubmit", {}, "a"));
  await hook(post("Stop", {}, "b"));   // the end of a turn is no reason to start following
  await hook({ ...post("UserPromptSubmit", {}, "b"), cwd: "/home/someone/other-project/" });
  await hook(post("PreToolUse", { tool_name: "Read", tool_input: { file_path: "/x.js" }, tool_use_id: "t1" }, "b"));
  await hook(post("Stop", {}, "a"));
  const a = await stream.next("session"), b = await stream.next("session");
  assert.deepEqual([a.project, b.project], ["demo", "other-project"]);
  assert.match(a.s, /^[0-9a-f]{16}$/, "the session's real id stays here");
  assert.notEqual(a.s, b.s);
  await new Promise(done => setTimeout(done, 30));
  const of = s => stream.seen("e").filter(e => e.s === s).map(e => e.type);
  assert.deepEqual(of(a.s), ["session_start", "prompt", "turn_end"]);
  assert.deepEqual(of(b.s), ["session_start", "prompt", "tool_start"]);

  // A page that opens now is told about both, each with its own past, and then that this was all.
  const late = await listen();
  await late.next("ready");
  assert.deepEqual(late.seen("session").map(x => x.s), [a.s, b.s]);
  assert.deepEqual(late.seen("e").filter(e => e.s === b.s).map(e => e.type), ["session_start", "prompt", "tool_start"]);
  await stream.close();
  await late.close();
});

test("a session that ended is let go after a while, a silent one after hours, and one that comes back starts afresh", async t => {
  let time = 1e12;
  const { hook, listen } = await serve(t, { now: () => time });
  const stream = await listen();
  await hook(post("UserPromptSubmit", {}, "a"));
  await hook(post("UserPromptSubmit", {}, "b"));
  const a = await stream.next("session"), b = await stream.next("session");
  await hook(post("SessionEnd", { reason: "other" }, "a"));
  await hook(post("PreToolUse", { tool_name: "Read", tool_input: { file_path: "/z.js" }, tool_use_id: "a9" }, "a"));   // resumed
  assert.equal((await stream.next("session")).s, a.s, "the same name, so the same pet");
  assert.deepEqual(stream.seen("gone"), [], "which does not leave the page in between");
  await hook(post("SessionEnd", { reason: "other" }, "a"));
  time += OVER_MS + 1;
  await hook(post("PreToolUse", { tool_name: "Read", tool_input: { file_path: "/z.js" }, tool_use_id: "b1" }, "b"));
  assert.deepEqual(await stream.next("gone"), { s: a.s });
  time += QUIET_MS + 1;
  await hook(post("UserPromptSubmit", {}, "c"));
  assert.deepEqual(await stream.next("gone"), { s: b.s });
  await stream.close();
});

test("there is room for so many: another gets in only when an ended or long quiet one makes way", async t => {
  let time = 1e12;
  const { hook, listen } = await serve(t, { now: () => time });
  const stream = await listen(), names = [];
  for (let i = 0; i < MAX_SESSIONS; i++) {
    await hook(post("UserPromptSubmit", {}, "n" + i));
    names.push((await stream.next("session")).s);
  }
  assert.equal((await hook(post("UserPromptSubmit", {}, "extra"))).status, 200, "Claude Code is never held up by it");
  await new Promise(done => setTimeout(done, 30));
  assert.deepEqual([stream.seen("session"), stream.seen("gone")], [[], []], "all are in use");
  await hook(post("SessionEnd", { reason: "other" }, "n3"));
  await hook(post("UserPromptSubmit", {}, "extra"));
  assert.deepEqual(await stream.next("gone"), { s: names[3] });
  await stream.next("session");
  time += STALE_MS + 1;
  for (let i = 0; i < MAX_SESSIONS; i++) if (i !== 3 && i !== 5) await hook(post("UserPromptSubmit", {}, "n" + i));
  await hook(post("UserPromptSubmit", {}, "extra"));
  await hook(post("UserPromptSubmit", {}, "another"));
  assert.deepEqual(await stream.next("gone"), { s: names[5] });
  await stream.close();
});

test("two sessions can ask at once: each request says whose it is, and an answer reaches only its own", async t => {
  const { hook, listen, answer } = await serve(t, { answerSeconds: 5 });
  const page = await listen({ answer: true });
  await page.next("hello");
  await hook(post("UserPromptSubmit", {}, "a"));
  await hook(post("UserPromptSubmit", {}, "b"));
  const a = await page.next("session"), b = await page.next("session");
  const fromA = hook(permission("git push", "a"), { path: ASK_PATH });
  const askA = await page.next("ask");
  const fromB = hook(permission("rm -rf build", "b"), { path: ASK_PATH });
  const askB = await page.next("ask");
  assert.deepEqual([askA.s, askB.s], [a.s, b.s]);
  assert.equal((await answer({ id: askB.id, action: "deny" })).status, 204);
  assert.equal(JSON.parse((await fromB).body).hookSpecificOutput.decision.behavior, "deny");
  assert.equal((await answer({ id: askA.id, action: "allow" })).status, 204);
  assert.equal(JSON.parse((await fromA).body).hookSpecificOutput.decision.behavior, "allow");
  await page.close();
});

test("tokens are counted for each session by itself, and a session's tally goes when it does", async t => {
  const totals = { "/t/a.jsonl": { spent: 500, context: 100 }, "/t/b.jsonl": { spent: 9000, context: 200 } }, forgotten = [];
  let time = 1e12;
  const { hook, listen } = await serve(t, { now: () => time, usage: { read: async path => totals[path], forget: path => forgotten.push(path) } });
  const stream = await listen();
  for (const s of ["a", "b"]) await hook(post("UserPromptSubmit", { transcript_path: "/t/" + s + ".jsonl" }, s));
  const a = await stream.next("session"), b = await stream.next("session");
  await stream.next("info");
  await stream.next("info");
  await new Promise(done => setTimeout(done, 30));
  const tokens = s => stream.seen("e").filter(e => e.s === s && e.tokens).map(e => e.tokens);
  assert.deepEqual([tokens(a.s), tokens(b.s)], [[500], [9000]]);
  await hook(post("SessionEnd", {}, "a"));
  time += OVER_MS + 1;
  await hook(post("Stop", {}, "b"));
  assert.deepEqual(forgotten, ["/t/a.jsonl"]);
  await stream.close();
});

/* ---- answering, and failing safe ---- */

test("fail safe: with no page listening, a permission prompt gets an empty reply at once", async t => {
  const { hook } = await serve(t);
  await hook(post("UserPromptSubmit", {}, "safe-1"));
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "rm -rf build" }, tool_use_id: "t1" }, "safe-1"));
  const began = Date.now();
  const res = await hook(permission("rm -rf build", "safe-1"), { path: ASK_PATH });
  assert.equal(res.status, 200);
  assert.equal(res.body, "");
  assert.ok(Date.now() - began < HOLD * 500, "not held");
  const asked = await hook(post("PreToolUse", { tool_name: "AskUserQuestion", tool_input: QUESTIONS, tool_use_id: "q1" }, "safe-1"), { path: ASK_PATH });
  assert.equal(asked.body, "");
});

test("fail safe: a page that is only watching is never asked, and the hook is not held for it", async t => {
  const { hook, listen } = await serve(t);
  const watcher = await listen();
  await watcher.next("hello");
  await hook(post("UserPromptSubmit", {}, "safe-2"));
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "t1" }, "safe-2"));
  const began = Date.now();
  const res = await hook(permission("git push", "safe-2"), { path: ASK_PATH });
  assert.equal(res.body, "");
  assert.ok(Date.now() - began < HOLD * 500);
  await new Promise(done => setTimeout(done, 50));
  assert.deepEqual(watcher.seen("ask"), []);
  assert.ok(watcher.seen("e").some(e => e.type === "waiting"), "it still sees that the session is waiting");
  await watcher.close();
});

test("fail safe: no click in time gives an empty reply, and the question is withdrawn from the page", async t => {
  const { hook, listen, answer } = await serve(t);
  const page = await listen({ answer: true });
  assert.equal((await page.next("hello")).answerSeconds, HOLD);
  await hook(post("UserPromptSubmit", {}, "safe-3"));
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "t1" }, "safe-3"));
  const began = Date.now();
  const pendingReply = hook(permission("git push", "safe-3"), { path: ASK_PATH });
  const ask = await page.next("ask");
  assert.deepEqual({ kind: ask.kind, tool: ask.tool, fields: ask.fields, complete: ask.complete },
    { kind: "permission", tool: "Bash", fields: [{ name: "tool", value: "Bash" }, { name: "command", value: "git push" }], complete: true });
  assert.match(ask.id, /^[0-9a-f]{32}$/);
  const res = await pendingReply;
  assert.ok(Date.now() - began >= HOLD * 1000 - 50, "held for the page");
  assert.equal(res.status, 200);
  assert.equal(res.body, "");
  assert.deepEqual(await page.next("ask_done"), { id: ask.id, outcome: "expired" });
  assert.equal((await answer({ id: ask.id, action: "allow" })).status, 404, "too late to answer");
  await page.close();
});

test("fail safe: closing the page hands the question straight back", async t => {
  const { hook, listen, answer } = await serve(t);
  const page = await listen({ answer: true });
  await page.next("hello");
  await hook(post("UserPromptSubmit", {}, "safe-4"));
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "t1" }, "safe-4"));
  const began = Date.now();
  const pendingReply = hook(permission("git push", "safe-4"), { path: ASK_PATH });
  const ask = await page.next("ask");
  await page.close();
  const res = await pendingReply;
  assert.equal(res.body, "");
  assert.ok(Date.now() - began < HOLD * 1000 - 100, "it did not wait out the clock");
  assert.equal((await answer({ id: ask.id, action: "allow" })).status, 404);
});

test("fail safe: stopping the server hands every held question back unanswered", async () => {
  const other = await start({ port: 0, live: { secret: () => SECRET, answerSeconds: 30, usage: false } });
  const { hook, listen } = client(other.address().port, other.liveKey);
  const page = await listen({ answer: true });
  await page.next("hello");
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "t1" }));
  const pendingReply = hook(permission("git push"), { path: ASK_PATH });
  await page.next("ask");
  await new Promise(done => other.close(done));
  const res = await pendingReply;
  assert.equal(res.status, 200);
  assert.equal(res.body, "");
});

test("a click on Allow or Deny becomes the hook's reply, for that one request", async t => {
  for (const [action, behavior, settled] of [["allow", "allow", { type: "waiting", done: true }], ["deny", "deny", { type: "tool_end", rejected: true }]]) {
    const { hook, listen, answer } = await serve(t);
    const page = await listen({ answer: true });
    await page.next("hello");
    await hook(post("UserPromptSubmit", {}, "click-" + action));
    await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "t1" }, "click-" + action));
    const pendingReply = hook(permission("git push", "click-" + action), { path: ASK_PATH });
    const ask = await page.next("ask");
    assert.equal((await answer({ id: ask.id, action })).status, 204);
    const res = await pendingReply;
    assert.match(res.headers["content-type"], /^application\/json/);
    const reply = JSON.parse(res.body);
    assert.equal(reply.hookSpecificOutput.hookEventName, "PermissionRequest");
    assert.equal(reply.hookSpecificOutput.decision.behavior, behavior);
    assert.equal(reply.hookSpecificOutput.decision.updatedPermissions, undefined, "nothing is allowed for next time");
    assert.deepEqual(await page.next("ask_done"), { id: ask.id, outcome: action });
    assert.equal((await answer({ id: ask.id, action })).status, 404, "an answer counts once");
    // The pet is told the wait is over.
    await new Promise(done => setTimeout(done, 30));
    const last = page.seen("e").pop();
    for (const [key, value] of Object.entries(settled)) assert.equal(last[key], value, action + " " + key);
    await page.close();
  }
});

test("a chosen option becomes the answer to the question", async t => {
  const { hook, listen, answer } = await serve(t);
  const page = await listen({ answer: true });
  await page.next("hello");
  await hook(post("UserPromptSubmit", {}, "ask-1"));
  const call1 = post("PreToolUse", { tool_name: "AskUserQuestion", tool_input: QUESTIONS, tool_use_id: "q1" }, "ask-1");
  assert.equal((await hook(call1)).body, "", "the watching post is answered at once");
  const pendingReply = hook(call1, { path: ASK_PATH });
  const ask = await page.next("ask");
  assert.equal(ask.kind, "question");
  assert.deepEqual(ask.questions[0].options.map(o => o.label), ["Teal", "Coral"]);
  assert.equal((await answer({ id: ask.id, action: "answer", picks: [5] })).status, 400, "not one of the options");
  assert.equal((await answer({ id: ask.id, action: "answer", picks: ["Coral"] })).status, 400, "the page sends a choice, never text");
  assert.equal((await answer({ id: ask.id, action: "allow" })).status, 400, "a question is not a permission");
  assert.equal((await answer({ id: ask.id, action: "answer", picks: [1] })).status, 204);
  const reply = JSON.parse((await pendingReply).body).hookSpecificOutput;
  assert.equal(reply.hookEventName, "PreToolUse");
  assert.equal(reply.permissionDecision, "allow");
  assert.deepEqual(reply.updatedInput, { questions: QUESTIONS.questions, answers: { "Which colour?": "Coral" } });
  assert.equal(page.seen("e").filter(e => e.type === "tool_start").length, 1, "posted twice, shown once");
  await page.close();
});

test("\"answer in Claude Code\" hands the question back with nothing decided", async t => {
  const { hook, listen, answer } = await serve(t);
  const page = await listen({ answer: true });
  await page.next("hello");
  await hook(post("UserPromptSubmit", {}, "pass-1"));
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "t1" }, "pass-1"));
  const pendingReply = hook(permission("git push", "pass-1"), { path: ASK_PATH });
  const ask = await page.next("ask");
  assert.equal((await answer({ id: ask.id, action: "pass" })).status, 204);
  assert.equal((await pendingReply).body, "");
  assert.deepEqual(await page.next("ask_done"), { id: ask.id, outcome: "passed" });
  await page.close();
});

test("only the page can answer, and only the question it was shown", async t => {
  const { call, hook, key, listen, answer, origin } = await serve(t);
  const page = await listen({ answer: true });
  await page.next("hello");
  await hook(post("UserPromptSubmit", {}, "guard-1"));
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "echo ok; " + "#".repeat(3000) }, tool_use_id: "t1" }, "guard-1"));
  const pendingReply = hook(permission("echo ok; " + "#".repeat(3000), "guard-1"), { path: ASK_PATH });
  const ask = await page.next("ask");
  assert.equal(ask.complete, false);
  const body = { id: ask.id, action: "deny" };
  assert.equal((await answer(body, {})).status, 403, "no Origin: not the page");
  assert.equal((await answer(body, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await answer(body, { Origin: origin.replace("127.0.0.1", "localhost") })).status, 403, "the Origin must be the address the request came to");
  assert.equal((await answer(body, { Origin: origin, "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await call("POST", ANSWER_PATH, { headers: { Origin: origin, [KEY_HEADER]: key, "Content-Type": "text/plain" }, body: JSON.stringify(body) })).status, 415, "a form cannot post it");
  assert.equal((await call("GET", ANSWER_PATH, { headers: { Origin: origin } })).status, 405);
  assert.equal((await answer({ id: "f".repeat(32), action: "deny" })).status, 404, "a made-up id");
  assert.equal((await answer({ action: "deny" })).status, 404);
  assert.equal((await answer("{ not json", undefined, true)).status, 400);
  assert.equal((await answer({ id: ask.id, action: "always" })).status, 400);
  assert.equal((await answer({ id: ask.id })).status, 400);
  assert.equal((await answer({ id: ask.id, action: "allow" })).status, 400, "a command too long to show cannot be allowed from here");
  // After all of that the request is still waiting, undecided.
  assert.equal((await answer(body)).status, 204);
  assert.equal(JSON.parse((await pendingReply).body).hookSpecificOutput.decision.behavior, "deny");
  await page.close();
});

test("things the pet cannot answer are never held: a plan, a call that needs no answer", async t => {
  const { hook, listen } = await serve(t);
  const page = await listen({ answer: true });
  await page.next("hello");
  await hook(post("UserPromptSubmit", {}, "plan-1"));
  await hook(post("PreToolUse", { tool_name: "ExitPlanMode", tool_input: { plan: "1. do it" }, tool_use_id: "p1" }, "plan-1"));
  const began = Date.now();
  assert.equal((await hook(post("PermissionRequest", { tool_name: "ExitPlanMode", tool_input: { plan: "1. do it" } }, "plan-1"), { path: ASK_PATH })).body, "");
  assert.equal((await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" }, tool_use_id: "t2" }, "plan-1"), { path: ASK_PATH })).body, "");
  assert.ok(Date.now() - began < HOLD * 500);
  await new Promise(done => setTimeout(done, 30));
  assert.deepEqual(page.seen("ask"), []);
  await page.close();
});

test("answering can be turned off, and how long a question is held is checked, not guessed", async t => {
  assert.equal(parseAnswerSeconds(undefined), ANSWER_SECONDS);
  assert.equal(parseAnswerSeconds(""), ANSWER_SECONDS);
  assert.equal(parseAnswerSeconds("0"), 0);
  assert.equal(parseAnswerSeconds(" 120 "), 120);
  assert.equal(parseAnswerSeconds("300"), 300);
  for (const bad of ["301", "-1", "1.5", "a minute", "1e2", "99999"]) assert.throws(() => parseAnswerSeconds(bad), /SHELLMATE_ANSWER_SECONDS must be a whole number/, bad);

  const { hook, listen } = await serve(t, { answerSeconds: 0 });
  const page = await listen({ answer: true });
  assert.equal((await page.next("hello")).answerSeconds, 0);
  await hook(post("PreToolUse", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "t1" }));
  assert.equal((await hook(permission("git push"), { path: ASK_PATH })).body, "");
  await page.close();
});
