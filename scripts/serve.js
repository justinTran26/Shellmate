#!/usr/bin/env node
/**
 * The local web server behind `npm start`. Standard library only.
 *
 * The page uses JavaScript modules, which browsers refuse to load from a file
 * opened straight from disk, so something has to serve it. This does that and
 * nothing more, because the folder it sits in may hold private transcripts:
 *
 *   - it listens on this machine only (127.0.0.1), never on the network;
 *   - it serves a fixed list of files (PUBLIC below) and answers 404 for
 *     everything else, including dotfiles, node_modules, tests and transcripts;
 *   - a path has to be spelled exactly: no "..", no "//", no encoded tricks;
 *   - for files it only reads. Anything but GET and HEAD is refused.
 *
 * The one thing it does besides serve files is live mode (see live.js): a
 * handful of fixed paths that take hook posts from Claude Code on this machine
 * and stream them to the page. Those have their own checks, listed there.
 *
 *   npm start                 http://127.0.0.1:4173, and prints a link with the key live mode needs
 *   PORT=8080 npm start       another port (0 picks any free one)
 *   SHELLMATE_ANSWER_SECONDS=120 npm start
 *                             how long a question is held for a click on the page (0: never)
 */
import { realpathSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createLive, parseAnswerSeconds } from "./live.js";

/** Loopback only. There is deliberately no way to change this from outside. */
export const HOST = "127.0.0.1";
export const DEFAULT_PORT = 4173;

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** The app itself, and nothing else. A path is public only if it matches one of these exactly. */
const PUBLIC = [/^index\.html$/, /^styles\.css$/, /^favicon\.svg$/, /^src\/[A-Za-z0-9_-]+\.js$/];

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
};

/** Sent with every response. */
const HEADERS = {
  "Cache-Control": "no-store",                       // always the file as it is on disk now
  "X-Content-Type-Options": "nosniff",               // the browser must not guess a type
  "Cross-Origin-Resource-Policy": "same-origin",     // other sites cannot pull these files into their pages
  "X-Frame-Options": "DENY",                         // or show the page inside a frame
};

/**
 * Maps a request URL to a file inside `root`, or null when it is not a public file.
 * Nothing is tidied up on the way: "/src/../index.html" is not "/index.html", it is a 404.
 */
export function resolvePath(url, root = ROOT) {
  let pathname;
  try { pathname = decodeURIComponent(String(url).split(/[?#]/, 1)[0]); } catch { return null; }
  if (!pathname.startsWith("/")) return null;
  const rel = pathname === "/" ? "index.html" : pathname.slice(1);
  if (!PUBLIC.some(re => re.test(rel))) return null;
  return join(root, ...rel.split("/"));
}

/**
 * Reads PORT. Unset or empty gives the default; anything that is not a whole
 * number from 0 to 65535 is an error, never a silent fallback.
 */
export function parsePort(value, fallback = DEFAULT_PORT) {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  const text = String(value).trim();
  const port = /^\d{1,5}$/.test(text) ? Number(text) : NaN;
  if (!(port >= 0 && port <= 65535)) throw new Error(`PORT must be a whole number from 0 to 65535, got "${text}".`);
  return port;
}

/**
 * The request handler. `root` can be pointed at another folder, which is how the tests use it.
 * `live` is live mode's handler (see createLive in live.js); without one, files are all it serves.
 */
export function createApp({ root = ROOT, live = null } = {}) {
  let realRoot;
  const send = (req, res, status, headers, body) => {
    res.writeHead(status, { ...HEADERS, "Content-Length": body.length, ...headers });
    res.end(req.method === "HEAD" ? undefined : body);
  };
  const notFound = (req, res) => send(req, res, 404, { "Content-Type": "text/plain; charset=utf-8" }, Buffer.from("Not found\n"));

  return async function app(req, res) {
    try {
      if (live && live.handle(req, res)) return;
      if (req.method !== "GET" && req.method !== "HEAD") {
        send(req, res, 405, { "Content-Type": "text/plain; charset=utf-8", Allow: "GET, HEAD", Connection: "close" }, Buffer.from("Method not allowed\n"));
        return;
      }
      const file = resolvePath(req.url || "/", root);
      if (!file) { notFound(req, res); return; }
      let body;
      try {
        // A public name that is a link to somewhere outside the folder is not a public file.
        realRoot ??= await realpath(root);
        const real = await realpath(file);
        if (!real.startsWith(realRoot + sep)) { notFound(req, res); return; }
        body = await readFile(real);
      } catch {
        notFound(req, res);
        return;
      }
      send(req, res, 200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" }, body);
    } catch {
      if (!res.headersSent) res.writeHead(500, { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" });
      res.end("Server error\n");
    }
  };
}

/** Why listening failed, in words a person can act on. */
function listenError(err, port) {
  if (err.code === "EADDRINUSE") {
    return new Error(`Port ${port} is already in use. Shellmate may already be running: try http://${HOST}:${port}. ` +
      `To use another port: PORT=${port === 65535 ? port - 1 : port + 1} npm start`, { cause: err });
  }
  if (err.code === "EACCES") return new Error(`Not allowed to listen on port ${port}. Pick one above 1023: PORT=${DEFAULT_PORT} npm start`, { cause: err });
  return new Error(`Could not start the server on port ${port}: ${err.message}`, { cause: err });
}

/**
 * Start serving on 127.0.0.1. Resolves with the server once it is listening
 * (read the real port from `server.address().port`); rejects with a plain
 * message when the port is taken.
 *
 * `live` holds options for live mode (see createLive in live.js), or is
 * `false` to serve files only. Closing the server ends live mode too.
 * `server.liveKey` is the key a page needs for live mode ("" without it).
 */
export function start({ port = DEFAULT_PORT, root = ROOT, live = {} } = {}) {
  return new Promise((done, fail) => {
    const hub = live ? createLive({ headers: HEADERS, ...live }) : null;
    const server = createServer(createApp({ root, live: hub }));
    server.liveKey = hub ? hub.key : "";
    // Pages listening to the live stream hold their connections open, so they are let go before the server stops.
    const close = server.close.bind(server);
    server.close = callback => { if (hub) hub.close(); return close(callback); };
    server.once("error", err => { if (hub) hub.close(); fail(listenError(err, port)); });
    server.listen(port, HOST, () => done(server));
  });
}

/** True when this file was run directly, not imported. Compares real paths, so a symlinked folder still counts. */
function runDirectly() {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (runDirectly()) {
  try {
    const server = await start({ port: parsePort(process.env.PORT), live: { answerSeconds: parseAnswerSeconds(process.env.SHELLMATE_ANSWER_SECONDS) } });
    // The key goes after "#", which a browser keeps to itself: it is not part of any request.
    console.log(`Shellmate is running. Open this link:\n\n  http://${HOST}:${server.address().port}/#key=${server.liveKey}\n\n` +
      "It is new each time, and works like a password for live mode, so do not share it. (Ctrl+C to stop)");
    // Ctrl+C hands any question being held for the page back to Claude Code before the process goes.
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { server.close(); server.closeAllConnections(); });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
