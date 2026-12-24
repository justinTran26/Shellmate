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

/** A here-document inside a quoted text: git commit -m "$(cat <<'EOF' ... EOF)". A quote in it does not end the text around it. */
const DOC_IN_QUOTES = /^\$\(\s*cat\s*<<-?\s*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n(?:[\s\S]*?\n)??[ \t]*\2[ \t]*(?=\n|\)|$)/;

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
      for (i++; i < src.length && src[i] !== c; i++) {
        if (c !== "\"") continue;
        const doc = src[i] === "$" && DOC_IN_QUOTES.exec(src.slice(i));
        if (doc) i += doc[0].length - 1; else if (src[i] === "\\") i++;
      }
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

/**
 * Commands that stay on until somebody stops them: servers, and runners that watch the files. Each pattern is tried from
 * the first word of a step. Work is not held up by one of these, and with any other command in the background it is.
 */
const STAYS_ON = [
  /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|develop|start|serve|server|preview|watch|storybook)(?:[:.][\w:.-]+)?(?:\s|$)/,
  /^vite(?!\s+(?:build|optimize)\b)(?:\s|$)/,
  /^(?:next|nuxt|nuxi|astro|remix|wrangler|storybook|expo|gatsby|vercel|netlify|convex|react-scripts|vue-cli-service|webpack|ng|firebase)\s+(?:dev|develop|start|serve|preview|emulators:start)\b/,
  /^(?:nodemon|webpack-dev-server|http-server|live-server|json-server|serve|ngrok|air)(?:\s|$)/,
  /^node\s+(?:-\S+\s+)*(?:\S*\/)?(?:dev-?)?serve(?:r)?\.[cm]?[jt]s\b/,
  /^python[\d.]*\s+(?:-m\s+http\.server|(?:\S*\/)?manage\.py\s+runserver)\b/,
  /^(?:flask|streamlit)\s+run\b/, /^(?:uvicorn|gunicorn|hypercorn)(?:\s|$)/, /^jupyter(?:-|\s+)(?:lab|notebook)\b/,
  /^(?:rails|bundle\s+exec\s+rails)\s+(?:s|server)(?:\s|$)/, /^php\s+(?:-S|artisan\s+serve)\b/,
  /^(?:hugo\s+server|jekyll\s+serve|mkdocs\s+serve|caddy\s+run|cloudflared\s+tunnel)\b/,
  /^docker(?:-compose|\s+compose)\s+(?:-\S+\s+(?:[^-\s]\S*\s+)?)*up\b(?!.*\s(?:-d|--detach)(?:\s|$))/,
  /^tail\s+(?:.*\s)?(?:-\w*[fF]\w*|--follow\S*)(?:\s|$)/,
  /^tsc\b.*\s-w(?:\s|$)/, /\s--watch(?:All)?(?:\s|$)/,
];
/** Whether a command that was left running is one of them. It goes by its last step: "npm run dev & npm test" is over when the tests are. */
export function staysOn(command) {
  const plain = String(command || "").replace(/\d*>&\d+|&>+/g, " ");   // "2>&1" is not the end of a step
  const last = commandSteps(plain).findLast(step => !/^(?:tee|cat|grep|true)\b/.test(step)) ?? "";
  return STAYS_ON.some(re => re.test(last));
}

/* ---- shipping ---- */

/** Where git's own options may stand: "git -C app --no-pager commit". */
const GIT = "^git(?:\\s+(?:-[Cc]\\s+\\S+|-\\S+))*\\s+";
/** The ways to ship something, the biggest first: what a step of a command has to look like, and what makes it only a rehearsal. */
const SHIPPING = [
  ["release", /^(?:npm|pnpm|yarn|bun|cargo)\s+publish\b/, /\s(?:-n|--dry-run|--help|-h)(?:\s|$)/],
  ["release", /^gh\s+release\s+create\b/, /\s(?:-d|--draft|--help|-h)(?:\s|$)/],   // here -n are the notes
  ["merge", /^(?:gh\s+pr|glab\s+mr)\s+merge\b/, /\s(?:--(?:auto|disable-auto|help)\b|-h(?:\s|$))/],
  ["pr", /^(?:gh\s+pr|glab\s+mr)\s+create\b/, /\s(?:--(?:dry-run|help)\b|-h(?:\s|$))/],
  ["push", new RegExp(GIT + "push(?:\\s|$)"), /\s(?:-[a-z]*[nd][a-z]*|--dry-run|--delete|--help)(?:\s|$)/i],
  // Your own branches. Taking in what others did ("git merge origin/main") puts nothing out of the door.
  ["join", new RegExp(GIT + "merge(?:\\s|$)"), /\s(?:--(?:abort|quit|squash|no-commit|ff-only|help)(?:\s|$)|(?:origin|upstream)\/)/],
  ["commit", new RegExp(GIT + "commit(?:\\s|$)"), /\s(?:--dry-run|--help)(?:\s|$)/],
];
/** The same through a connector: the end of the tool's name. */
const SHIPPING_TOOLS = [
  ["release", /create_release$/], ["merge", /merge_(?:pull|merge)_request$/], ["pr", /create_(?:pull|merge)_request$/], ["push", /push_files$/], ["commit", /create_or_update_file$/],
];

/**
 * What a call ships if it works: "commit", "join" (merges one branch into another), "push", "pr" (opens a pull request),
 * "merge" (merges one), "release" (publishes), or "" for nothing.
 */
export function shipKind(tool, command) {
  if (toolFamily(tool) === "Mcp") return SHIPPING_TOOLS.find(([, re]) => re.test(tool))?.[0] ?? "";
  if (tool !== "Bash") return "";
  const steps = commandSteps(command);
  return SHIPPING.find(([, re, not]) => steps.some(step => re.test(step) && !not.test(step)))?.[0] ?? "";
}

/**
 * What is printed when nothing was shipped after all. The exit status alone does not say, for the same reasons as with
 * tests. One command can do several of these, and what one of them says is no news about another: "Everything
 * up-to-date" is about the push, and the pull request opened after it is open all the same.
 */
const NOT_SHIPPED = Object.freeze({
  commit: /\bnothing (?:added )?to commit\b|\bno changes added to commit\b|^husky - .*(?:failed|exited)|^- hook id: /m,
  join: /^Already up[ -]to[ -]date|^CONFLICT |^Automatic merge failed/m,
  push: /^Everything up-to-date/m,
  pr: /\balready exists:|^pull request create failed/m,
  merge: /\bis not mergeable\b/,
  release: /^npm (?:ERR!|error) /m,
});
const FAILED = /^(?:error|fatal): /m, REJECTED = /^\s*! \[(?:remote )?rejected\]/m;
/** And what they print when it was, whatever else is there: "git commit && git status" ends with "nothing to commit" because it worked. */
const DID_SHIP = Object.freeze({ commit: /^\[[^\]\n]+ [0-9a-f]{7,40}\] /m, push: /^\s*(?:[0-9a-f]{7,40}\.\.[0-9a-f]{7,40}|\* \[new (?:branch|tag)\])\s/m });
const isOut = (text, ships) => Boolean(DID_SHIP[ships]?.test(text));
const isNotOut = (text, ships) => REJECTED.test(text) || (!isOut(text, ships) && (FAILED.test(text) || Boolean(NOT_SHIPPED[ships]?.test(text))));
const endOf = output => String(output || "").slice(-20000);
/** @param {string} ships what it was to ship (see shipKind) */
export const wasShipped = (output, ships) => !isNotOut(endOf(output), ships);

/**
 * What a call that failed has failed at: "tests", what it was to ship, or "" for something else. "git push && gh pr
 * checks" can fail with the push long done, and "npm test && git push" with every test passed.
 * @param {{ kind?: string, ships?: string }} call
 */
export function blameFor({ kind, ships }, output) {
  const text = endOf(output);
  if (kind === "test" && (testsFailed(text) || !ships || !(isOut(text, ships) || isNotOut(text, ships)))) return "tests";
  return ships && (REJECTED.test(text) || !isOut(text, ships)) ? ships : "";
}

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

/** The desktop app's own calls that put a card in front of you and come back with your answer. What the card is about, the name, and when it does. */
const CARDS = [
  ["chat", /^mcp__ccd_session__start_session$/, input => input.initiation === "offer"],
  ["app", /^mcp__computer-use__request_access$/],
  ["site", /^mcp__Claude_Browser__request_access$/],
  ["folder", /^mcp__ccd_directory__request_directory$/, input => !input.path],   // with a path it may be allowed without asking
];
/** What a call that waits at such a card wants: "chat", "app", "site", "folder", or "" when it does not wait. */
export const cardKind = (tool, input) => CARDS.find(([, re, when]) => re.test(tool) && (!when || when(input || {})))?.[0] ?? "";

/* ---- a question at the end of a turn ---- */

/** A question is kept up to this long, in characters. */
export const QUESTION_MAX = 200;
const oneLine = text => String(text ?? "").replace(/\s+/g, " ").trim();
const kept = text => oneLine(text).slice(0, QUESTION_MAX).replace(/[\ud800-\udbff]$/, "");   // not half an emoji

/** The call Claude ends a turn with in the desktop app. If it wants something from you, the app shows that in a box with buttons. */
export const WRAP_UP = "mcp__ccd_turn__wrap_up";
/** The question in it, or "" when nothing is waiting for you. */
export const askedInBox = input => (typeof input?.ask === "string" ? kept(input.ask) : "");
/** Whether the app took it: it turns down a box with a button that would do nothing, and says so. */
export const wasBoxShown = output => !/^\s*Not shown\b/.test(String(output || ""));

/** What AskUserQuestion asks: the first question, and how many more there are. */
export function askedIn(input) {
  const list = Array.isArray(input?.questions) ? input.questions.map(q => kept(q?.question)).filter(Boolean) : [];
  return list.length > 1 ? list[0] + " (+" + (list.length - 1) + " more)" : list[0] ?? "";
}

/** Questions that are only good manners: they ask what you want next, which it is your turn to say anyway. */
const MANNERS = /\banything else\b|\bhelp (?:you )?(?:with|today|with today)\?$|\bhow can i help\b|^what\b.*\bnext\?$/i;

/** Markdown as it reads: without the marks around words. Those inside a word (my_file.py) and in `code` are no marks. */
const unmarked = text => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").split(/(`+[^`]*`+)/)
  .map((part, i) => (i % 2 ? part.replace(/`/g, "") : part.replace(/(^|[^\p{L}\p{N}_*])([*_]{1,3})(?=\S)(.+?)(?<=\S)\2(?![\p{L}\p{N}_*])/gu, "$1$3"))).join("");
/** One of a list: "- this", "2. that", "B) the other". */
const ITEM = /^\s*(?:[-*+\u2022]|\d{1,2}[.)]|[A-Za-z][.)])\s+/;
/** What may follow a question without making it less of one: a picture, how to answer it, or a word that it is up to you. */
const AFTERS = [/[\s\p{Extended_Pictographic}\p{Emoji_Modifier}\u{fe0f}\u{200d}]+$/u, /\s*[([]\s*y(?:es)?\s*\/\s*no?\s*[)\]]$/i, /(?<=[?\uff1f]["\u201d)]?\s+)(?:just )?(?:let me know|say the word|your call|up to you)\b[^.!?]*[.!]?$/i];
/** Where one sentence ends and the next begins. "e.g. the typos" and "vs. that" go on. */
const SENTENCE = /(?<=(?<!\b(?:e\.g|i\.e|vs|etc))[.!?]["\u201d)]*)\s+(?=["'\u201c\u2018(]*[\p{Lu}\p{Lo}\p{N}])|(?<=[\u3002\uff01\uff1f])(?=.)/u;
const OPENING = /^["'\u201c\u2018\u00ab(]+/, CLOSING = /["'\u201d\u2019\u00bb)]+$/;

/** The question a line ends with, or "". */
function questionIn(line) {
  if (/^\s*>/.test(line)) return "";   // quoted: a draft for somebody else, say
  let words = unmarked(line.trim().replace(ITEM, "").replace(/^#+\s+/, "")).trim();
  for (const after of AFTERS) words = words.replace(after, "").trim();
  const question = words.split(SENTENCE).pop().trim(), bare = question.replace(OPENING, "").replace(CLOSING, "").trim();
  if (!/[?\uff1f\u061f]!*$/.test(bare)) return "";
  if (/["\u201d\u00bb]$/.test(question) && !OPENING.test(question)) return "";   // The button says "Delete all?"
  return MANNERS.test(bare) ? "" : kept(!OPENING.test(question) && question.includes("(") ? question : bare);
}

/**
 * The question a reply ends with, or "" if it does not end with one. Only its last line counts: a question further up has
 * been answered since, or was never meant for you. Only when that line is one of a list to choose from, the one above the
 * list does, if it is put to you: "What changed?" is a heading.
 */
export function lastQuestion(text) {
  const lines = String(text ?? "").trimEnd().split("\n"), last = questionIn(lines.at(-1));
  if (last || !ITEM.test(lines.at(-1))) return last;
  const above = questionIn(lines.findLast(line => line.trim() && !ITEM.test(line) && !/^\s{2}/.test(line)) ?? "");
  return /\b(?:you|your|should (?:i|we)|shall (?:i|we)|want me|(?:can|may) i)\b/i.test(above) ? above : "";
}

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
