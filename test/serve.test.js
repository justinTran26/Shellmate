import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DEFAULT_PORT, HOST, parsePort, resolvePath, start } from "../scripts/serve.js";

const SCRIPT = fileURLToPath(new URL("../scripts/serve.js", import.meta.url));

/**
 * Send one request exactly as written and read the whole reply. A plain socket
 * is used because fetch() and http.request() tidy up or refuse odd paths, and
 * the odd paths are the point.
 */
function request(port, target, method = "GET") {
  return new Promise((resolve, reject) => {
    const socket = connect(port, HOST);
    const chunks = [];
    socket.setTimeout(5000, () => socket.destroy(new Error("no reply to " + method + " " + target)));
    socket.on("connect", () => socket.write(`${method} ${target} HTTP/1.1\r\nHost: ${HOST}:${port}\r\nConnection: close\r\n\r\n`));
    socket.on("data", chunk => chunks.push(chunk));
    socket.on("error", reject);
    socket.on("close", () => {
      const text = Buffer.concat(chunks).toString("latin1");
      const cut = text.indexOf("\r\n\r\n");
      const [statusLine, ...lines] = text.slice(0, cut < 0 ? text.length : cut).split("\r\n");
      const headers = Object.fromEntries(lines.map(line => [line.slice(0, line.indexOf(":")).toLowerCase(), line.slice(line.indexOf(":") + 1).trim()]));
      resolve({ status: Number(statusLine.split(" ")[1]), headers, body: cut < 0 ? "" : text.slice(cut + 4) });
    });
  });
}

/** Paths that must never be answered with a file, whatever is on disk. */
const FORBIDDEN = [
  // climbing out of the folder, plainly and in disguise
  "/../secret", "/src/../../etc/passwd", "/..%2f..%2fetc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/%252e%252e/etc/passwd",
  "/src/..%5c..%5cetc%5cpasswd", "/src\\..\\..\\etc\\passwd", "/....//....//etc/passwd",
  // absolute paths and other hosts
  "//etc/passwd", "/%2fetc/passwd", "/C:/Windows/win.ini", "//evil.example/index.html", "http://evil.example/index.html", "index.html",
  // null bytes and broken encoding
  "/src/main.js%00.html", "/index.html%00", "/%00", "/%E0%A4%A", "/%",
  // real files that are not part of the app
  "/.git/config", "/.env", "/.gitignore", "/.claude/launch.json", "/package.json", "/package-lock.json", "/README.md", "/LICENSE",
  "/node_modules/eslint/package.json", "/fixtures/sample-session.jsonl", "/test/pet.test.js", "/scripts/serve.js", "/docs/lineup.png",
  "/session.jsonl", "/src/", "/src", "/src/nested/x.js", "/src/main.js/", "/src/main.js.map", "/src/.hidden.js", "/src/main.mjs",
  // other spellings of public files: a path is served as written or not at all
  "/src/../index.html", "/./index.html", "/src//main.js", "//index.html", "/src/./main.js", "/src%2fmain.js/..", "/INDEX.HTML", "/index.html/",
];

test("the dev server serves the app", () => {
  assert.ok(resolvePath("/").endsWith(sep + "index.html"));
  assert.ok(resolvePath("/index.html?x=1").endsWith(sep + "index.html"));
  assert.ok(resolvePath("/index.html#top").endsWith(sep + "index.html"));
  assert.ok(resolvePath("/src/main.js").endsWith(["", "src", "main.js"].join(sep)));
  assert.ok(resolvePath("/src/main.js?v=../../etc/passwd").endsWith(["", "src", "main.js"].join(sep)), "a query string is not part of the path");
  assert.ok(resolvePath("/styles.css"));
  assert.ok(resolvePath("/favicon.svg"));
  assert.equal(resolvePath("/src/main.js", join("some", "where")), join("some", "where", "src", "main.js"));
});

test("the dev server serves nothing else", () => {
  for (const url of FORBIDDEN) assert.equal(resolvePath(url), null, url);
});

test("PORT is checked, not guessed", () => {
  assert.equal(parsePort(undefined), DEFAULT_PORT);
  assert.equal(parsePort(""), DEFAULT_PORT);
  assert.equal(parsePort("  "), DEFAULT_PORT);
  assert.equal(parsePort("8080"), 8080);
  assert.equal(parsePort(" 8080 "), 8080);
  assert.equal(parsePort("0"), 0, "0 asks the system for any free port");
  assert.equal(parsePort("65535"), 65535);
  for (const bad of ["abc", "80a", "-1", "65536", "99999", "123456", "1.5", "1e3", "0x50", "80 81", "127.0.0.1:80"]) {
    assert.throws(() => parsePort(bad), /PORT must be a whole number/, bad);
  }
});

let server, port;
before(async () => { server = await start({ port: 0 }); port = server.address().port; });
after(() => new Promise(done => server.close(done)));

test("it listens on this machine only", () => {
  assert.equal(HOST, "127.0.0.1");
  assert.equal(server.address().address, "127.0.0.1");
});

test("the page and its modules come back with the right type and headers", async () => {
  const types = { "/": "text/html; charset=utf-8", "/index.html": "text/html; charset=utf-8", "/styles.css": "text/css; charset=utf-8",
    "/favicon.svg": "image/svg+xml", "/src/main.js": "text/javascript; charset=utf-8", "/src/main.js?t=1": "text/javascript; charset=utf-8" };
  for (const [path, type] of Object.entries(types)) {
    const res = await request(port, path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers["content-type"], type, path);
    assert.equal(res.headers["x-content-type-options"], "nosniff", path);
    assert.equal(res.headers["cache-control"], "no-store", path);
    assert.equal(res.headers["cross-origin-resource-policy"], "same-origin", path);
    assert.equal(res.headers["x-frame-options"], "DENY", path);
    assert.equal(Number(res.headers["content-length"]), Buffer.byteLength(res.body, "latin1"), path);
    assert.ok(res.body.length > 0, path);
  }
  assert.match((await request(port, "/")).body, /<title>Shellmate<\/title>/);
});

test("HEAD gives the headers without the body", async () => {
  const get = await request(port, "/styles.css"), head = await request(port, "/styles.css", "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.body, "");
  assert.equal(head.headers["content-length"], get.headers["content-length"]);
  assert.equal(head.headers["content-type"], get.headers["content-type"]);
});

test("everything else is refused over HTTP too, with no file in the reply", async () => {
  for (const path of FORBIDDEN) {
    const res = await request(port, path);
    assert.ok(res.status === 404 || res.status === 400, `${path} -> ${res.status}`);
    assert.ok(res.body.length < 100, path);
  }
  // A raw null byte or a space never reaches the handler: Node's HTTP parser turns the request away.
  for (const path of ["/index.html\0", "/src/main.js\0.html", "/index.html extra"]) {
    assert.notEqual((await request(port, path)).status, 200, JSON.stringify(path));
  }
  const missing = await request(port, "/src/no-such-module.js");
  assert.equal(missing.status, 404);
  assert.equal(missing.headers["x-content-type-options"], "nosniff");
  assert.equal(missing.headers["content-type"], "text/plain; charset=utf-8");
});

test("it only reads: other methods are refused", async () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
    const res = await request(port, "/index.html", method);
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.allow, "GET, HEAD", method);
    assert.ok(!res.body.includes("<html"), method);
  }
  for (const method of ["TRACE", "BREW", "get"]) assert.notEqual((await request(port, "/index.html", method)).status, 200, method);
});

test("a public name that links out of the folder is not served", async t => {
  const dir = mkdtempSync(join(tmpdir(), "shellmate-serve-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "app"), secret = join(dir, "secret.js");
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "index.html"), "<p>home</p>");
  writeFileSync(join(root, "src", "real.js"), "export const real = 1;");
  writeFileSync(secret, "export const secret = 1;");
  try {
    symlinkSync(secret, join(root, "src", "leak.js"));
    symlinkSync(join(root, "src", "real.js"), join(root, "src", "alias.js"));
  } catch {
    t.skip("cannot create symbolic links here");
    return;
  }
  const other = await start({ port: 0, root });
  t.after(() => new Promise(done => other.close(done)));
  const at = other.address().port;
  assert.equal((await request(at, "/")).body, "<p>home</p>");
  assert.equal((await request(at, "/src/real.js")).status, 200);
  assert.equal((await request(at, "/src/alias.js")).status, 200, "a link that stays inside the folder is fine");
  const leak = await request(at, "/src/leak.js");
  assert.equal(leak.status, 404);
  assert.ok(!leak.body.includes("secret"));
  assert.equal((await request(at, "/styles.css")).status, 404, "a public name with no file behind it");
});

test("a taken port is reported in plain words", async () => {
  await assert.rejects(start({ port }), err => {
    assert.match(err.message, new RegExp(`Port ${port} is already in use`));
    assert.match(err.message, /PORT=\d+ npm start/);
    return true;
  });
});

/** Run the script as `npm start` does, with the given PORT, and collect what it prints until it exits or says it is running. */
function run(portValue) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT], { env: { ...process.env, PORT: portValue }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("the server script neither started nor stopped")); }, 10000);
    const finish = result => { clearTimeout(timer); resolve(result); };
    child.stderr.on("data", chunk => { err += chunk; });
    child.stdout.on("data", chunk => {
      out += chunk;
      const url = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out);
      if (url) finish({ child, out, port: Number(url[1]) });
    });
    child.on("error", reject);
    child.on("exit", code => finish({ code, out, err }));
  });
}

test("run as a script, it starts, serves, and can be stopped", async () => {
  const running = await run("0");
  try {
    assert.ok(running.port > 0, running.out);
    assert.equal((await request(running.port, "/")).status, 200);
    assert.equal((await request(running.port, "/package.json")).status, 404);
  } finally {
    const gone = new Promise(done => running.child.once("exit", done));
    running.child.kill();
    await gone;
  }
});

test("run as a script, a bad or taken PORT stops it with a message and exit code 1", async () => {
  const bad = await run("eighty");
  assert.equal(bad.code, 1);
  assert.match(bad.err, /PORT must be a whole number from 0 to 65535, got "eighty"/);
  assert.equal(bad.out, "");
  const taken = await run(String(port));
  assert.equal(taken.code, 1);
  assert.match(taken.err, new RegExp(`Port ${port} is already in use`));
  assert.ok(!taken.err.includes("    at "), "no stack trace");
});
