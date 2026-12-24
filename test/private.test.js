import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

/**
 * What the plugin asks Claude Code for, and all of it. A plugin gets nothing it
 * does not name like this: it has no fetch, no files and no programs of its own.
 * Before you add one, see what SECURITY.md promises. Never one that reaches the
 * network, a model or a connector ($.http, $.model, $.agent, $.mcp, $.tool.call),
 * nor one that writes a file.
 */
const ASKED_FOR = [
  "clock.after", "clock.every", "clock.now", "command.register", "env.get", "fs.read", "fs.stat", "process.run",
  "session.id", "session.info", "session.root", "session.surfaces", "session.usage", "store.delete", "store.get", "store.keys", "store.set",
  "ui.close", "ui.invalidate", "ui.log", "ui.open", "ui.panes", "ui.resolve", "ui.toast",
];
const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), PLUGIN = join(ROOT, "hooks/register.tsx");
const text = path => readFileSync(path, "utf8"), code = path => text(path).replace(/\/\*[\s\S]*?\*\/|(?<![:"'])\/\/.*$/gm, "");

/** The plugin's file and everything it is made of. */
function parts(path, seen = new Set()) {
  if (seen.has(path)) return seen;
  seen.add(path);
  for (const [, from] of text(path).matchAll(/^(?:import|export)\b[^;'"]*?from\s+["'](\.{1,2}\/[^"']+\.js)["']/gm)) parts(join(dirname(path), from), seen);
  return seen;
}

test("the plugin asks for nothing that could take what it sees off this computer", () => {
  const asked = [...new Set([...code(PLUGIN).matchAll(/\$\.([a-z]+\.[a-zA-Z]+)/g)].map(match => match[1]))].sort();
  assert.deepEqual(asked, ASKED_FOR);
});

test("no part of the plugin has a way out of its own", () => {
  const all = [...parts(PLUGIN)];
  assert.ok(all.length > 10, "the parts were found: " + all.length);
  for (const path of all) assert.doesNotMatch(code(path), /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*\(|\brequire\s*\(|https?:\/\/(?!www\.w3\.org\/2000\/svg)/, path);
});

test("the one program it runs opens a chat in the Claude app", () => {
  const runs = [...code(PLUGIN).matchAll(/\$\.process\.run\((\[[^\]]*\])/g)].map(match => match[1]);
  assert.equal(runs.length, 3);
  for (const run of runs) assert.match(run, /^\[(?:'open'|'explorer\.exe'|'xdg-open'), address\]$/);
  assert.match(code(PLUGIN), /const address = linkTo\(card\.link\)/);
});

test("installing the plugin downloads nothing but the plugin", () => {
  // Claude Code installs whatever a lock file lists, tools for working on the code too, and whatever the plugin itself depends on.
  for (const lock of ["package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb"]) assert.ok(!existsSync(join(ROOT, lock)), lock);
  const { dependencies, optionalDependencies, devDependencies } = JSON.parse(text(join(ROOT, "package.json")));
  assert.deepEqual([dependencies, optionalDependencies], [undefined, undefined]);
  for (const version of Object.values(devDependencies)) assert.match(version, /^\d+\.\d+\.\d+$/, "without a lock file a version has to be exact");
});

test("the plugin tells whoever installs it that it needs no website", () => {
  assert.deepEqual(JSON.parse(text(join(ROOT, ".claude-plugin/plugin.json"))).network, { hosts: [] });
});
