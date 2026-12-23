import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ANSWER_SECONDS_MAX, ASK_PATH, ASK_TIMEOUT, HOOK_PATH, SECRET_HEADER, addHooks, countHooks, hookEntries, readSettings, removeHooks } from "../scripts/hooks.js";
import { HOOK_EVENTS } from "../src/live.js";

const SCRIPT = fileURLToPath(new URL("../scripts/hooks.js", import.meta.url));
const SECRET = "a".repeat(64);
const handlers = entries => Object.values(entries).flat().flatMap(group => group.hooks);

test("the hooks cover every event live mode listens to, and post only to this machine", () => {
  const entries = hookEntries({ port: 4173, secret: SECRET });
  assert.deepEqual(Object.keys(entries).sort(), [...HOOK_EVENTS].sort());
  assert.equal(entries.SessionStart, undefined, "SessionStart does not take HTTP hooks");
  for (const handler of handlers(entries)) {
    assert.equal(handler.type, "http");
    assert.match(handler.url, /^http:\/\/127\.0\.0\.1:4173\/hook(\/ask)?$/);
    assert.deepEqual(handler.headers, { [SECRET_HEADER]: SECRET });
    assert.ok(handler.timeout > 0);
    assert.equal(handler.onFailure, undefined, "a hook that fails must never block the session");
    assert.equal(handler.allowedEnvVars, undefined, "nothing from the environment is sent");
  }
  assert.ok(hookEntries({ port: 8080, secret: SECRET }).Stop[0].hooks[0].url.startsWith("http://127.0.0.1:8080/"));
});

test("only the two answerable events go to the path that may hold a request open", () => {
  const entries = hookEntries({ port: 4173, secret: SECRET });
  const asks = Object.entries(entries).flatMap(([event, groups]) => groups.filter(g => g.hooks.some(h => h.url.endsWith(ASK_PATH))).map(g => [event, g.matcher]));
  assert.deepEqual(asks, [["PreToolUse", "AskUserQuestion"], ["PermissionRequest", undefined]]);
  for (const handler of handlers(entries)) {
    if (handler.url.endsWith(ASK_PATH)) assert.equal(handler.timeout, ASK_TIMEOUT);
    else { assert.ok(handler.url.endsWith(HOOK_PATH)); assert.ok(handler.timeout <= 10, "a server that hangs cannot stall the session for long"); }
  }
  assert.ok(ASK_TIMEOUT > ANSWER_SECONDS_MAX, "the server always answers before Claude Code gives up on it");
});

const OTHERS = {
  model: "some-model",
  hooks: {
    PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "/usr/local/bin/check-command" }] }],
    Stop: [{ hooks: [{ type: "http", url: "https://hooks.example.test/stop", headers: { Authorization: "Bearer $TOKEN" }, allowedEnvVars: ["TOKEN"] }] }],
    SessionStart: [{ hooks: [{ type: "command", command: "echo hello" }] }],
  },
  permissions: { allow: ["Bash(npm test)"] },
};

test("installing adds to what is there and changes nothing else", () => {
  const before = JSON.stringify(OTHERS);
  const added = addHooks(OTHERS, hookEntries({ port: 4173, secret: SECRET }));
  assert.equal(JSON.stringify(OTHERS), before, "the input is not changed");
  assert.equal(added.model, "some-model");
  assert.deepEqual(added.permissions, OTHERS.permissions);
  assert.deepEqual(Object.keys(added), ["model", "hooks", "permissions"], "keys keep their order");
  assert.deepEqual(added.hooks.PreToolUse[0], OTHERS.hooks.PreToolUse[0], "other hooks come first, untouched");
  assert.deepEqual(added.hooks.Stop[0], OTHERS.hooks.Stop[0]);
  assert.deepEqual(added.hooks.SessionStart, OTHERS.hooks.SessionStart);
  assert.equal(added.hooks.PreToolUse.length, 3);
  assert.equal(countHooks(added), handlers(hookEntries({ port: 4173, secret: SECRET })).length);
  assert.equal(countHooks(OTHERS), 0, "another HTTP hook is not mistaken for one of these");
  assert.deepEqual(addHooks({}, hookEntries({ port: 4173, secret: SECRET })).hooks, hookEntries({ port: 4173, secret: SECRET }));
  assert.deepEqual(addHooks(undefined, { Stop: [] }), { hooks: { Stop: [] } });
});

test("installing twice does not double up: the old entries are replaced", () => {
  const once = addHooks(OTHERS, hookEntries({ port: 4173, secret: SECRET }));
  const twice = addHooks(once, hookEntries({ port: 8080, secret: "b".repeat(64) }));
  assert.equal(countHooks(twice), countHooks(once));
  assert.ok(!JSON.stringify(twice).includes(SECRET), "the old secret is gone");
  assert.ok(!JSON.stringify(twice).includes(":4173/"));
});

test("uninstalling takes out exactly what installing put in", () => {
  const added = addHooks(OTHERS, hookEntries({ port: 4173, secret: SECRET }));
  const { settings, removed } = removeHooks(added);
  assert.equal(removed, countHooks(added));
  assert.deepEqual(settings, OTHERS);
  assert.deepEqual(Object.keys(settings.hooks), Object.keys(OTHERS.hooks));

  // With nothing else in the file, nothing is left behind: not even an empty "hooks".
  assert.deepEqual(removeHooks(addHooks({ theme: "dark" }, hookEntries({ port: 4173, secret: SECRET }))).settings, { theme: "dark" });
  assert.deepEqual(removeHooks(addHooks({}, hookEntries({ port: 4173, secret: SECRET }))).settings, {});

  // A group shared with someone else's handler keeps the other handler.
  const mixed = { hooks: { Stop: [{ hooks: [{ type: "command", command: "say done" }, hookEntries({ port: 1, secret: SECRET }).Stop[0].hooks[0]] }] } };
  assert.deepEqual(removeHooks(mixed), { settings: { hooks: { Stop: [{ hooks: [{ type: "command", command: "say done" }] }] } }, removed: 1 });

  for (const untouched of [{}, { hooks: {} }, OTHERS, { hooks: { Stop: "odd" } }, { hooks: { Stop: [null, 3, { hooks: "odd" }] } }]) {
    assert.deepEqual(removeHooks(untouched), { settings: untouched, removed: 0 });
  }
});

/** A folder to stand in for the home folder: a settings file to change and a place for the secret. */
function sandbox(t, settings) {
  const dir = mkdtempSync(join(tmpdir(), "shellmate-hooks-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "claude", "settings.json"), home = join(dir, "shellmate");
  if (settings !== undefined) {
    mkdirSync(join(dir, "claude"));
    writeFileSync(file, typeof settings === "string" ? settings : JSON.stringify(settings, null, 2) + "\n");
  }
  const run = (...args) => {
    const env = { ...process.env, SHELLMATE_HOME: home, CLAUDE_CONFIG_DIR: join(dir, "claude") };
    delete env.PORT;
    return spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: "utf8", input: "" });
  };
  return { file, home, run, read: () => JSON.parse(readFileSync(file, "utf8")) };
}

test("install shows what it will add and writes nothing until told to", t => {
  const { file, home, run } = sandbox(t, OTHERS);
  const before = readFileSync(file, "utf8");
  const shown = run("install");
  assert.equal(shown.status, 1);
  assert.match(shown.stdout, /adds these hooks to .*settings\.json/);
  assert.match(shown.stdout, /"PermissionRequest"/);
  assert.match(shown.stdout, /http:\/\/127\.0\.0\.1:4173\/hook/);
  assert.match(shown.stdout, /Not asked, because this is not a terminal/);
  assert.match(shown.stdout, /Nothing was changed/);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal(existsSync(home), false, "not even the secret is made before the go-ahead");
});

test("install --yes writes the hooks and makes a secret only this user can read; uninstall undoes both", t => {
  const { file, home, run, read } = sandbox(t, OTHERS);
  const installed = run("install", "--yes", "--port", "4273");
  assert.equal(installed.status, 0, installed.stderr);
  const secret = readFileSync(join(home, "secret"), "utf8").trim();
  assert.match(secret, /^[0-9a-f]{64}$/);
  assert.ok(!installed.stdout.includes(secret), "the secret is not printed");
  if (process.platform !== "win32") assert.equal(statSync(join(home, "secret")).mode & 0o777, 0o600);
  const settings = read();
  assert.equal(settings.hooks.Stop[1].hooks[0].url, "http://127.0.0.1:4273/hook");
  assert.equal(settings.hooks.Stop[1].hooks[0].headers[SECRET_HEADER], secret);
  assert.deepEqual(settings.permissions, OTHERS.permissions);
  assert.match(run("status").stdout, /Live mode is installed: \d+ Shellmate hooks/);

  // Again: same secret, no duplicates.
  assert.equal(run("install", "--yes").status, 0);
  assert.equal(readFileSync(join(home, "secret"), "utf8").trim(), secret);
  assert.equal(countHooks(read()), countHooks(settings));

  const shown = run("uninstall");
  assert.equal(shown.status, 1);
  assert.match(shown.stdout, /removes \d+ Shellmate hooks/);
  assert.equal(countHooks(read()), countHooks(settings), "asked first");
  assert.equal(run("uninstall", "--yes").status, 0);
  assert.deepEqual(read(), OTHERS);
  assert.equal(existsSync(home), false, "the secret and its folder are gone");
  assert.match(run("status").stdout, /not installed/);
  assert.match(run("uninstall", "--yes").stdout, /Nothing to remove/);
  assert.equal(readFileSync(file, "utf8").endsWith("\n"), true);
});

test("a settings file that is a link stays one, and the file it leads to is changed", { skip: process.platform === "win32" }, t => {
  const { file, run, read } = sandbox(t, OTHERS), real = join(file, "..", "..", "dotfiles.json");
  renameSync(file, real);
  symlinkSync(real, file);
  assert.equal(run("install", "--yes").status, 0);
  assert.equal(lstatSync(file).isSymbolicLink(), true);
  assert.ok(countHooks(JSON.parse(readFileSync(real, "utf8"))) > 0);
  assert.equal(run("uninstall", "--yes").status, 0);
  assert.equal(lstatSync(file).isSymbolicLink(), true);
  assert.deepEqual(read(), OTHERS);
});

test("install makes the settings file when there is none, and --settings picks another", t => {
  const { file, run, read } = sandbox(t);
  assert.equal(run("install", "--yes").status, 0);
  assert.deepEqual(Object.keys(read()), ["hooks"]);
  const other = join(file, "..", "..", "project", ".claude", "settings.local.json");
  assert.equal(run("install", "--yes", "--settings", other).status, 0);
  assert.equal(countHooks(JSON.parse(readFileSync(other, "utf8"))), countHooks(read()));
});

test("a settings file it cannot understand is left exactly as it is", t => {
  for (const [text, message] of [["{ not json", /not valid JSON, so it was left alone/], ["[1, 2]", /does not hold a JSON object/], ["{\"hooks\": []}", /"hooks" in .* is not an object/]]) {
    const { file, home, run } = sandbox(t, text);
    for (const command of ["install", "uninstall"]) {
      const res = run(command, "--yes");
      assert.equal(res.status, 1, command);
      assert.match(res.stderr, message);
      assert.ok(!res.stderr.includes("    at "), "no stack trace");
    }
    assert.equal(readFileSync(file, "utf8"), text);
    assert.equal(existsSync(home), false);
    assert.throws(() => readSettings(file), message);
  }
  assert.deepEqual(readSettings(join(tmpdir(), "shellmate-no-such-file.json")), {});
});

test("the command line is checked, not guessed", t => {
  const { run } = sandbox(t);
  assert.match(run().stdout, /Usage: node scripts\/hooks\.js <install \| uninstall \| status>/);
  assert.equal(run("reinstall").status, 1);
  for (const [args, message] of [[["install", "--port", "eighty"], /port must be a whole number/], [["install", "--port", "0"], /port must be a whole number/],
    [["install", "--settings"], /--settings needs a value/], [["install", "--force"], /Unknown option "--force"/]]) {
    const res = run(...args);
    assert.equal(res.status, 1, args.join(" "));
    assert.match(res.stderr, message);
  }
});
