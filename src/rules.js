/** Rules that turn raw tool activity into meaning. Extend the lists here; nothing else needs to change. */

/* ---- how long the pet's reactions last ---- */

/** A party (tests passed, work shipped, or a clean session end) and an oops (a failed call) last this long, in ms. */
export const PARTY_MS = 4000;
export const SAD_MS = 3000;
/** He nods for this long when you say no, long enough to be seen after whatever he was doing; */
export const NOD_MS = 2500;
/** and is relieved for this long when the context was compacted. */
export const RELIEF_MS = 3200;
/** Talking lasts 1.2 to 4 seconds, by how much was said. */
export const TALK_MIN_MS = 1200;      // a few words
export const TALK_MAX_MS = 4000;      // a long reply; it does not hold the floor for longer than this
export const TALK_MS_PER_TOKEN = 3;

/* ---- how full he is, and how proud ---- */

/** With this much of the context window in use he is stuffed. Claude Code makes room by itself at about 0.84, so much later than this would never be seen. */
export const STUFFED_FROM = 0.75;
/** Every this many passing test runs in one session earn him a crown. */
export const CROWN_EVERY = 10;

/** How long the pet talks for something `size` tokens long. */
export function talkMs(size) {
  return Math.max(TALK_MIN_MS, Math.min(TALK_MAX_MS, TALK_MIN_MS + (size || 0) * TALK_MS_PER_TOKEN));
}

/* ---- shell commands ---- */

/** Words that may come before the real command in a step: shell keywords, wrappers, and `NAME=value` settings. */
const STEP_PREFIX = new RegExp("^(?:" + [
  "(?:if|then|else|elif|do|while|until|!|time|sudo|exec|command|nohup|nice|env|xvfb-run)\\s+",
  "(?:npx|bunx|pnpx)\\s+(?:-\\S+\\s+)*",
  "(?:pnpm|yarn)\\s+(?:exec|dlx)\\s+",
  "(?:uv|poetry|pipenv|pdm|hatch|rye)\\s+run\\s+",
  "bundle\\s+exec\\s+",
  "timeout\\s+(?:-\\S+\\s+)*\\S+\\s+",
  "[A-Za-z_]\\w*=\\S*\\s+",
].join("|") + ")");

/**
 * The steps of a shell command: what is actually run, one entry per command,
 * each starting at its program name. Quoted text, comments and here-documents
 * are dropped, so a runner that is only mentioned (`grep "npm test" notes.md`,
 * a file written with `cat <<EOF`) is not mistaken for one that is run.
 */
export function commandSteps(command) {
  const src = String(command || ""), steps = [], pending = [];
  let cur = "";
  const flush = () => {
    let step = cur.replace(/\s+/g, " ").trim();
    cur = "";
    for (let before = ""; before !== step;) { before = step; step = step.replace(STEP_PREFIX, ""); }
    step = step.replace(/^[^\s=]*\//, "");            // ./node_modules/.bin/jest -> jest
    if (step) steps.push(step);
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") { if (src[i + 1] !== "\n") cur += src[i + 1] || ""; i++; continue; }
    if (c === "'" || c === "\"") {
      for (i++; i < src.length && src[i] !== c; i++) if (c === "\"" && src[i] === "\\") i++;
      cur += "''";
      continue;
    }
    if (c === "#" && (i === 0 || /\s/.test(src[i - 1]))) { while (i + 1 < src.length && src[i + 1] !== "\n") i++; continue; }
    if (c === "<" && src[i + 1] === "<") {
      const doc = /^<<-?\s*(['"]?)([A-Za-z_]\w*)\1/.exec(src.slice(i));
      if (doc) { pending.push(doc[2]); i += doc[0].length - 1; continue; }
    }
    if (c === "\n" && pending.length) {
      // Skip the body of each here-document opened on this line; one that never closes swallows the rest.
      for (const tag of pending.splice(0)) {
        const close = new RegExp("\\n[ \\t]*" + tag + "[ \\t]*(?=\\n|$)").exec(src.slice(i));
        i = close ? i + close.index + close[0].length - 1 : src.length;
      }
      flush();
      continue;
    }
    if ("&|;\n(){}`".includes(c)) { flush(); continue; }
    cur += c;
  }
  flush();
  return steps;
}

/**
 * A command counts as running the tests when one of its steps (see
 * commandSteps) matches one of these. Each pattern is tried from the first
 * word of a step, so add `/^mytool\s+test\b/` for a runner that is missing.
 */
export const TEST_COMMAND_PATTERNS = [
  /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|t)(?:[:.][\w:.-]+)?(?:\s|$)/,
  /^(?:yarn|pnpm|bun)\s+(?:vitest|jest|mocha|ava)(?:\s|$)/,
  /^(?:vitest|jest|mocha|ava|pytest|py\.test|rspec|phpunit|tox|nox|ctest)(?:\s|$)/,
  /^(?:playwright|cypress)\s+(?:test|run)\b/,
  /^node\s+(?:\S+\s+)*?--test\b/,
  /^python[\d.]*\s+-m\s+(?:pytest|unittest)\b/,
  /^(?:go|cargo|deno|dotnet|swift|mix|flutter|dart)\s+(?:nextest\s+run|test)\b/,
  /^(?:rake|rails)\s+(?:test|spec)\b/,
  /^php\s+artisan\s+test\b/,
  /^(?:mvn|mvnw|gradle|gradlew)\b.*\btest\b/,
  /^make\s+(?:\S+\s+)*?(?:test|check)(?:\s|$)/,
];

const GIT_STEP = /^(?:git|gh)(?:\s|$)/;
const INSTALL_STEP = new RegExp("^(?:" + [
  "(?:npm|pnpm|yarn|bun)\\s+(?:install|ci|add|i)\\b",
  "(?:pip[\\d.]*|uv\\s+pip|python[\\d.]*\\s+-m\\s+pip)\\s+install\\b",
  "(?:uv|poetry|pdm)\\s+(?:sync|add|install|lock)\\b",
  "(?:brew|apt|apt-get|gem|composer|bundle)\\s+install\\b",
  "cargo\\s+(?:build|add|install|fetch)\\b",
  "go\\s+(?:get|install|mod)\\b",
].join("|") + ")");

const isTestStep = step => TEST_COMMAND_PATTERNS.some(re => re.test(step));

export function isTestCommand(command) {
  return commandSteps(command).some(isTestStep);
}

/**
 * Whether a tool call was a test run: a shell command that runs the tests.
 * `kind` is the event's own verdict (see events.js), worked out from the whole
 * command; without it the target is judged, which may be only the command's start.
 */
export function isTestRun(tool, target, kind) {
  return tool === "Bash" && (kind ? kind === "test" : isTestCommand(target));
}

/**
 * What test runners print when tests fail. A test command's exit status is
 * often not the test runner's own ("npm test 2>&1 | tail -20" ends with tail's,
 * "npm test; echo done" with echo's), so the output is the better witness.
 * Each pattern is a runner's own summary or failure line, tried per line.
 */
export const TEST_FAILURE_PATTERNS = [
  /\b[1-9]\d*\s+(?:failed|failing|failures?)\b/i,          // "2 failed, 30 passed", "1 failing", "3 failures" (jest, vitest, pytest, mocha, rspec)
  /^\s*(?:#|\u2139)\s*fail\s+[1-9]/m,                       // "# fail 2", "ℹ fail 2" (TAP, node --test)
  /^\s*not ok\b/m,                                         // TAP
  /^\s*(?:\u2716|\u2717|\u00d7)\s/m,                         // a failed test's line: ✖ ✗ × (node --test, mocha, vitest)
  /^\s*(?:FAIL|FAILED)\b/m,                                // "FAIL src/a.test.js" (jest, vitest, go), "FAILED tests/a.py::test_x" (pytest), "FAILED (failures=1)" (unittest)
  /^--- FAIL\b/m,                                          // go test
  /test result: FAILED/,                                   // cargo test
  /\bAssertionError\b/,                                    // an assertion's own report
];

/** Whether a test run's output says that tests failed. Only the last 20,000 characters are read: the summary is at the end. */
export function testsFailed(output) {
  const text = String(output || "").slice(-20000);
  return TEST_FAILURE_PATTERNS.some(re => re.test(text));
}

/** What a shell command is for: "test", "git", "install", or plain "run". The first that any step matches wins. */
export function commandKind(command) {
  const steps = commandSteps(command);
  if (steps.some(isTestStep)) return "test";
  if (steps.some(step => GIT_STEP.test(step))) return "git";
  if (steps.some(step => INSTALL_STEP.test(step))) return "install";
  return "run";
}

/* ---- shipping ---- */

/** Where git's own options may stand: "git -C app --no-pager commit". */
const GIT = "^git(?:\\s+(?:-[Cc]\\s+\\S+|-\\S+))*\\s+";
/** The ways to ship something, the biggest first: what a step of a command has to look like, and what makes it only a rehearsal. */
const SHIPPING = [
  ["merge", /^gh\s+pr\s+merge\b/, /\s--(?:auto|disable-auto|help)\b/],
  ["pr", /^gh\s+pr\s+create\b/, /\s--(?:dry-run|help)\b/],
  ["push", new RegExp(GIT + "push(?:\\s|$)"), /\s(?:-[nd]|--dry-run|--delete|--help)(?:\s|$)/],
  ["commit", new RegExp(GIT + "commit(?:\\s|$)"), /\s(?:--dry-run|--help)(?:\s|$)/],
];
/** The same through a connector: the end of the tool's name. */
const SHIPPING_TOOLS = [["merge", /merge_pull_request$/], ["pr", /create_pull_request$/], ["push", /push_files$/]];

/** What a call ships if it works: "commit", "push", "pr" (opens a pull request), "merge" (merges one), or "" for nothing. */
export function shipKind(tool, command) {
  if (toolFamily(tool) === "Mcp") return SHIPPING_TOOLS.find(([, re]) => re.test(tool))?.[0] ?? "";
  if (tool !== "Bash") return "";
  const steps = commandSteps(command);
  return SHIPPING.find(([, re, not]) => steps.some(step => re.test(step) && !not.test(step)))?.[0] ?? "";
}

/** What git and gh print when nothing was shipped after all. The exit status alone does not say, for the same reasons as with tests. */
const NOT_SHIPPED = /^Everything up-to-date|\bnothing (?:added )?to commit\b|\bno changes added to commit\b|^\s*! \[(?:remote )?rejected\]|^(?:error|fatal): /m;
export const wasShipped = output => !NOT_SHIPPED.test(String(output || "").slice(-20000));

/**
 * What a shell call is for, from its whole input: { kind, ships } (see commandKind and shipKind). One started in the
 * background comes back at once, before it has done anything, so it is not known to have passed or shipped.
 */
export function commandFacts(input) {
  const kind = commandKind(input.command), isLater = input.run_in_background === true;
  return { kind: isLater && kind === "test" ? "run" : kind, ships: isLater ? "" : shipKind("Bash", input.command) };
}

/* ---- files ---- */

const DOC_EXTENSIONS = ["md", "mdx", "markdown", "txt", "rst", "adoc", "org", "tex", "rtf", "pdf", "docx"];
/** Pictures are looked at, not read as code; until they have a pose of their own they share the document one. */
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "heic", "tiff"];
const DATA_EXTENSIONS = [
  "json", "jsonl", "json5", "yaml", "yml", "toml", "ini", "cfg", "conf", "properties", "plist", "lock", "xml", "csv", "tsv", "env", "log",
  "gitignore", "dockerignore", "editorconfig", "npmrc",
];

/** What a file is, going by its extension: "docs", "data", or "code". */
export function fileKind(path) {
  const match = /\.([a-z0-9]+)$/i.exec(String(path || ""));
  const ext = match ? match[1].toLowerCase() : "";
  if (DOC_EXTENSIONS.includes(ext) || IMAGE_EXTENSIONS.includes(ext)) return "docs";
  if (DATA_EXTENSIONS.includes(ext)) return "data";
  return "code";
}

/* ---- tools ---- */

/** Tools that stop and ask the user something. While one runs, the pet is waiting for you. */
export const ASK_TOOLS = Object.freeze(["AskUserQuestion", "ExitPlanMode"]);

/** Tools that behave like another tool, as far as the pet is concerned. */
const TOOL_FAMILIES = Object.freeze({
  NotebookEdit: "Edit", MultiEdit: "Edit", NotebookRead: "Read", LS: "Glob",
  Task: "Agent", SendMessage: "Agent", ToolSearch: "Grep",
  BashOutput: "Bash", KillShell: "Bash", KillBash: "Bash", TaskOutput: "Bash", TaskStop: "Bash", Monitor: "Bash",
  TodoWrite: "Todo", TaskCreate: "Todo", TaskUpdate: "Todo", TaskList: "Todo", TaskGet: "Todo",
  ListMcpResourcesTool: "Mcp", ReadMcpResourceTool: "Mcp",
});
/** Families whose calls change files. */
const WRITE_FAMILIES = Object.freeze(["Edit", "Write"]);

/**
 * The family a tool belongs to, which decides its pose and wording: "Read",
 * "Edit", "Write", "Bash", "Grep", "Glob", "WebSearch", "WebFetch", "Agent",
 * "Todo" (task lists), "Mcp" (any connector tool), or the tool's own name.
 */
export function toolFamily(tool) {
  const name = String(tool || "");
  if (name.startsWith("mcp__")) return "Mcp";
  return Object.hasOwn(TOOL_FAMILIES, name) ? TOOL_FAMILIES[name] : name;
}

/* ---- going in circles ---- */

export const LOOP_WINDOW = 8;   // how many recent tool calls are remembered
export const LOOP_REPEATS = 3;  // this many identical calls in the window is a loop

/**
 * Spots an agent going in circles: the very same call LOOP_REPEATS times within
 * the last LOOP_WINDOW calls, getting the very same answer, with nothing changed
 * in between. Editing a file is progress, so it wipes the memory of everything
 * before it: repeating a test run after each fix is not a loop. A repeated call
 * whose answer changed is not one either: that is checking on something, such
 * as a build that is still running.
 */
export class LoopDetector {
  constructor() { this.reset(); }

  reset() { this.recent = []; }

  #entry(tool, target, key) {
    // Two edits to one file are only the same call if their whole input matches, so a file name is not enough.
    const id = key || (WRITE_FAMILIES.includes(toolFamily(tool)) ? "" : target);
    // A call with nothing to tell it apart by cannot be judged; it still counts as something else happening.
    return id ? tool + "|" + id : "";
  }

  /**
   * Record one tool call as it starts. Returns true while the agent is looping.
   * @param {string} tool
   * @param {string} target what the call acts on
   * @param {string} [key] identifies the exact call (see callKey in events.js); falls back to the target
   */
  record(tool, target, key) {
    const call = this.#entry(tool, target, key);
    if (WRITE_FAMILIES.includes(toolFamily(tool))) this.recent = this.recent.filter(r => r.call && r.call === call);
    this.recent.push({ call, answer: undefined });
    if (this.recent.length > LOOP_WINDOW) this.recent.shift();
    if (!call) return false;
    const same = this.recent.filter(r => r.call === call);
    // The answers so far must agree. Where they are not known (a source that does not report them), the calls alone decide.
    const answers = new Set(same.map(r => r.answer).filter(a => a !== undefined));
    return same.length >= LOOP_REPEATS && answers.size <= 1;
  }

  /**
   * Record what a call came back with (see resultKey in events.js). Returns true
   * when the answer differs from last time: something moved, so the earlier
   * calls stop counting.
   */
  answer(tool, target, key, answer) {
    const call = this.#entry(tool, target, key);
    if (!call || answer === undefined || answer === "") return false;
    const open = this.recent.findLast(r => r.call === call && r.answer === undefined);
    if (!open) return false;
    open.answer = answer;
    if (!this.recent.some(r => r.call === call && r.answer !== undefined && r.answer !== answer)) return false;
    this.recent = this.recent.filter(r => r === open || r.call !== call);
    return true;
  }
}
