#!/usr/bin/env node
/**
 * Installs and removes the Claude Code hooks that live mode needs. Standard
 * library only.
 *
 *   npm run live:install      show the hooks, ask, then add them to ~/.claude/settings.json
 *   npm run live:uninstall    show what would go, ask, then remove it and the secret
 *   npm run live:status       say whether they are installed
 *
 *   --settings <file>   another settings file, such as a project's .claude/settings.local.json
 *   --port <number>     the port Shellmate runs on, if not 4173 (or set PORT)
 *   --yes               do not ask
 *
 * A hook is a request Claude Code makes to this machine's own Shellmate server
 * (http://127.0.0.1:<port>/hook) each time something happens in a session.
 * Each carries a secret made here at install time, which the server checks, so
 * nothing else on the machine can feed the pet or see a question put to it.
 * The secret is kept in ~/.shellmate/secret (or under SHELLMATE_HOME).
 *
 * Nothing is written before it has been shown, and only this script's own
 * entries are ever changed or removed: they are the ones that carry the
 * secret's header.
 */
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

/** Where the server takes posts from Claude Code: every event here, and at ASK_PATH the two it may hold open for an answer. */
export const HOOK_PATH = "/hook";
export const ASK_PATH = "/hook/ask";
/** The header every hook post carries the secret in. It is also how this script recognises its own entries. */
export const SECRET_HEADER = "X-Shellmate-Secret";
const DEFAULT_PORT = 4173;

/** Seconds Claude Code waits for the server on an ordinary event. The server answers at once; this is for one that hangs. */
export const WATCH_TIMEOUT = 5;
/** The longest the server may hold a question open for an answer from the page, in seconds, */
export const ANSWER_SECONDS_MAX = 300;
/** and how long Claude Code waits on those hooks: a little longer, so the server always answers first. */
export const ASK_TIMEOUT = ANSWER_SECONDS_MAX + 20;

export const stateDir = () => process.env.SHELLMATE_HOME || join(homedir(), ".shellmate");
const secretFile = () => join(stateDir(), "secret");
export const defaultSettings = () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json");

/** The install's secret, or null when live mode has not been installed. */
export function readSecret() {
  try {
    const text = readFileSync(secretFile(), "utf8").trim();
    return /^[0-9a-f]{64}$/.test(text) ? text : null;
  } catch { return null; }
}

/** Make the secret if there is none yet. Only this user can read the file. */
function ensureSecret() {
  const found = readSecret();
  if (found) return found;
  const secret = randomBytes(32).toString("hex");
  mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
  writeFileSync(secretFile(), secret + "\n", { mode: 0o600 });
  chmodSync(secretFile(), 0o600);
  return secret;
}

/**
 * The hooks live mode needs, as they go under "hooks" in a settings file.
 * All are of type "http". None sets `onFailure`, so a hook that fails or times
 * out lets Claude Code carry on as if it were not there.
 */
export function hookEntries({ port = DEFAULT_PORT, secret }) {
  const base = "http://127.0.0.1:" + port;
  const watch = { type: "http", url: base + HOOK_PATH, timeout: WATCH_TIMEOUT, headers: { [SECRET_HEADER]: secret } };
  const ask = { type: "http", url: base + ASK_PATH, timeout: ASK_TIMEOUT, headers: { [SECRET_HEADER]: secret } };
  const every = handler => [{ hooks: [handler] }];
  return {
    UserPromptSubmit: every(watch),
    PreToolUse: [{ hooks: [watch] }, { matcher: "AskUserQuestion", hooks: [ask] }],
    PermissionRequest: every(ask),
    PostToolUse: every(watch),
    PostToolUseFailure: every(watch),
    PostToolBatch: every(watch),
    Notification: [{ matcher: "permission_prompt|elicitation_dialog|elicitation_url_dialog", hooks: [watch] }],
    PostCompact: every(watch),
    Stop: every(watch),
    SubagentStop: every(watch),
    StopFailure: every(watch),
    Interrupt: every(watch),
    SessionEnd: every(watch),
  };
}

const isObject = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isOurs = handler => isObject(handler) && isObject(handler.headers) && Object.keys(handler.headers).some(name => name.toLowerCase() === SECRET_HEADER.toLowerCase());

/**
 * A copy of `settings` without Shellmate's hooks. Everything else is left as
 * it was, in the order it was in; a group or event that held nothing else goes too.
 * @returns {{ settings: object, removed: number }} removed: how many hook handlers were taken out
 */
export function removeHooks(settings) {
  if (!isObject(settings) || !isObject(settings.hooks)) return { settings, removed: 0 };
  let removed = 0;
  const hooks = {};
  for (const [event, groups] of Object.entries(settings.hooks)) {
    if (!Array.isArray(groups)) { hooks[event] = groups; continue; }
    const kept = [];
    for (const group of groups) {
      if (!isObject(group) || !Array.isArray(group.hooks)) { kept.push(group); continue; }
      const handlers = group.hooks.filter(handler => !isOurs(handler));
      removed += group.hooks.length - handlers.length;
      if (handlers.length === group.hooks.length) kept.push(group);
      else if (handlers.length) kept.push({ ...group, hooks: handlers });
    }
    if (kept.length || !groups.length) hooks[event] = kept;
  }
  if (!removed) return { settings, removed: 0 };
  // "hooks" stays where it was in the file, or goes if nothing is left in it.
  const entries = Object.entries(settings).flatMap(([key, value]) => (key !== "hooks" ? [[key, value]] : Object.keys(hooks).length ? [[key, hooks]] : []));
  return { settings: Object.fromEntries(entries), removed };
}

/** A copy of `settings` with Shellmate's hooks added after whatever is there. Hooks from an earlier install are replaced. */
export function addHooks(settings, entries) {
  const clean = removeHooks(isObject(settings) ? settings : {}).settings;
  const hooks = { ...(isObject(clean.hooks) ? clean.hooks : {}) };
  for (const [event, groups] of Object.entries(entries)) hooks[event] = [...(Array.isArray(hooks[event]) ? hooks[event] : []), ...groups];
  return { ...clean, hooks };
}

/** How many of Shellmate's hook handlers a settings object holds. */
export const countHooks = settings => removeHooks(settings).removed;

/** Read a settings file. A missing file is an empty object; one that is not a JSON object is an error, never overwritten. */
export function readSettings(file) {
  let text;
  try { text = readFileSync(file, "utf8"); } catch (err) {
    if (err.code === "ENOENT") return {};
    throw new Error(`Could not read ${file}: ${err.message}`, { cause: err });
  }
  if (!text.trim()) return {};
  let settings;
  try { settings = JSON.parse(text); } catch (err) {
    throw new Error(`${file} is not valid JSON, so it was left alone (${err.message}).`, { cause: err });
  }
  if (!isObject(settings)) throw new Error(`${file} does not hold a JSON object, so it was left alone.`);
  if (settings.hooks !== undefined && !isObject(settings.hooks)) throw new Error(`"hooks" in ${file} is not an object, so the file was left alone.`);
  return settings;
}

/** The file itself, where the settings file is a link to one kept elsewhere (with your dotfiles, say). */
function linkedFile(file) {
  try { return realpathSync(file); } catch { return file; }   // not there yet
}

/** Write a settings file in one step, so a crash cannot leave half of one. A link to it stays a link. */
function writeSettings(path, settings) {
  const file = linkedFile(path);
  mkdirSync(dirname(file), { recursive: true });
  const temp = file + ".shellmate-" + process.pid;
  writeFileSync(temp, JSON.stringify(settings, null, 2) + "\n", { mode: 0o600 });
  renameSync(temp, file);
}

/** The entries as they will sit in the file, with the secret itself left out of what is printed. */
const shown = entries => JSON.stringify({ hooks: entries }, null, 2).replace(/"[0-9a-f]{64}"/g, "\"(the secret)\"");

function parseArgs(argv) {
  const args = { command: "", settings: defaultSettings(), port: undefined, yes: false };
  const rest = [...argv];
  while (rest.length) {
    const arg = rest.shift();
    if (arg === "--yes" || arg === "-y") args.yes = true;
    else if (arg === "--settings" || arg === "--port") {
      const value = rest.shift();
      if (value === undefined) throw new Error(arg + " needs a value.");
      args[arg.slice(2)] = value;
    } else if (!arg.startsWith("-") && !args.command) args.command = arg;
    else throw new Error(`Unknown option "${arg}". See the top of scripts/hooks.js for the options.`);
  }
  const port = args.port ?? process.env.PORT;
  args.port = port === undefined || String(port).trim() === "" ? DEFAULT_PORT : /^\d{1,5}$/.test(String(port).trim()) ? Number(port) : NaN;
  if (!(args.port >= 1 && args.port <= 65535)) throw new Error(`The port must be a whole number from 1 to 65535, got "${port}".`);
  return args;
}

async function confirm(question, yes) {
  if (yes) return true;
  if (!process.stdin.isTTY) {
    console.log(question + " Not asked, because this is not a terminal: run it again with --yes to go ahead.");
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return /^y(es)?$/i.test((await rl.question(question + " [y/N] ")).trim()); } finally { rl.close(); }
}

/** @returns {Promise<number>} the exit code */
export async function main(argv, log = console.log) {
  const args = parseArgs(argv);
  const settings = readSettings(args.settings), have = countHooks(settings);

  if (args.command === "status") {
    log(have ? `Live mode is installed: ${have} Shellmate hooks in ${args.settings}.` : `Live mode is not installed in ${args.settings}.`);
    log(readSecret() ? `The secret is in ${secretFile()}.` : "There is no secret yet; installing makes one.");
    return 0;
  }

  if (args.command === "install") {
    const entries = hookEntries({ port: args.port, secret: readSecret() || "0".repeat(64) });
    log(`Live mode adds these hooks to ${args.settings}${have ? ", in place of the Shellmate hooks already there" : ""}:\n`);
    log(shown(entries) + "\n");
    log(`Each one posts what Claude Code is doing to Shellmate on this machine (127.0.0.1:${args.port}) and nowhere else.`);
    log(`"(the secret)" is a random value kept in ${secretFile()}, which only your user can read.`);
    log("Your other settings and hooks are not touched. `npm run live:uninstall` takes these out again.\n");
    if (Array.isArray(settings.allowedHttpHookUrls)) log("Note: this file sets allowedHttpHookUrls. Claude Code will only run these hooks if that list covers the address above.\n");
    if (!(await confirm("Add them?", args.yes))) { log("Nothing was changed."); return 1; }
    writeSettings(args.settings, addHooks(settings, hookEntries({ port: args.port, secret: ensureSecret() })));
    log(`Done. Start Shellmate (npm start), open the link it prints, and choose "Change session", then "Watch live". Sessions already running pick the hooks up by themselves, or after a restart.`);
    return 0;
  }

  if (args.command === "uninstall") {
    if (!have && !existsSync(secretFile())) { log(`Nothing to remove: there are no Shellmate hooks in ${args.settings} and no secret.`); return 0; }
    log(`This removes ${have} Shellmate hook${have === 1 ? "" : "s"} from ${args.settings}` + (existsSync(secretFile()) ? ` and deletes ${secretFile()}.` : "."));
    log("Your other settings and hooks are not touched.\n");
    if (!(await confirm("Remove them?", args.yes))) { log("Nothing was changed."); return 1; }
    if (have) writeSettings(args.settings, removeHooks(settings).settings);
    rmSync(secretFile(), { force: true });
    try { rmdirSync(stateDir()); } catch { /* not empty, or not there: leave it */ }
    log("Done. Claude Code no longer posts anything to Shellmate.");
    return 0;
  }

  log("Usage: node scripts/hooks.js <install | uninstall | status> [--settings <file>] [--port <number>] [--yes]");
  return args.command ? 1 : 0;
}

function runDirectly() {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (runDirectly()) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
