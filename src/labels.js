/** All user-facing wording for states and events, in one place. No DOM. */
import { TOOL_VARIANTS, VARIANTS } from "./direct.js";
import { ASK_TOOLS, commandKind, isTestRun, toolFamily } from "./rules.js";

/**
 * What the pet is doing, per tool family (see toolFamily in rules.js). This is
 * the caption; a log line adds what it is doing it to ("Reading src/cart.js").
 */
export const VERBS = Object.freeze({
  Read: "Reading", Edit: "Editing", Write: "Writing", Bash: "Running",
  Grep: "Searching for", Glob: "Looking for files", WebSearch: "Searching the web", WebFetch: "Fetching",
  Agent: "Calling a helper", Todo: "Updating its to-do list", Mcp: "Using a connector",
});

/** Shell commands are named for what they are for (see commandKind in rules.js). */
const COMMAND_VERBS = Object.freeze({ run: VERBS.Bash, test: "Running the tests", git: "Using git", install: "Installing packages", friday: "Pushing on a Friday" });

/** What he ships (see shipKind in rules.js): while he is at it, when it is done, when it failed, and what he wants your OK for. */
const SHIPS = Object.freeze({
  commit: ["Committing", "Committed the changes", "The commit failed", "commit"],
  join: ["Merging a branch", "Merged a branch", "The merge failed", "merge a branch"],
  push: ["Pushing", "Pushed the changes", "The push failed", "push"],
  pr: ["Opening a pull request", "Opened a pull request", "The pull request failed", "open a pull request"],
  merge: ["Merging a pull request", "Merged a pull request", "The merge failed", "merge a pull request"],
  release: ["Publishing a release", "Published a release", "The release failed", "publish a release"],
});
const [AT_IT, SHIPPED, UNSHIPPED, TO_SHIP] = [0, 1, 2, 3];
const shipping = (ships, which) => (Object.hasOwn(SHIPS, ships || "") ? SHIPS[ships][which] : "");

/** Tools with no pose of their own that still deserve plain words. Anything else is "Using <its name>". */
const OTHER_VERBS = Object.freeze({
  Skill: "Using a skill", SubagentHandback: "Handing its report back", SendUserFile: "Sending you a file",
  Monitor: "Keeping watch", EnterPlanMode: "Starting a plan", EnterWorktree: "Setting up a workspace", ExitWorktree: "Leaving its workspace",
});

/** Phrases that read on into what they act on ("Reading a.js"); the rest take a colon ("Using git: git status"). */
const RUNS_ON = Object.freeze(["Reading", "Editing", "Writing", "Running", "Searching for", "Fetching"]);

/** What the pet wants when it stops to ask. */
const ASKS = Object.freeze({ AskUserQuestion: "Asked you a question", ExitPlanMode: "Has a plan for you to approve" });

/** The same at a card of the desktop app's own, by what it is about (see cardKind in rules.js). */
const CARD_WANTS = Object.freeze({ chat: "Asked if this should be a new chat", app: "Wants your OK to use an app", site: "Wants your OK to use a website", folder: "Wants you to pick a folder" });

/** What a permission request is for, per tool family: "Wants your OK to ...". */
const PERMISSIONS = Object.freeze({
  Bash: "run a command", Edit: "edit a file", Write: "write a file", Read: "read a file", Grep: "search your files", Glob: "look through your files",
  WebFetch: "fetch a web page", WebSearch: "search the web", Agent: "call a helper", Mcp: "use a connector",
});

/**
 * A tool's name as a person would say it. Connector tools are stored as
 * "mcp__server__do_a_thing"; that becomes "server: do a thing", or just
 * "do a thing" when the server part is a generated id.
 */
export function toolName(tool) {
  const name = String(tool || "tool");
  if (!name.startsWith("mcp__")) return name;
  const [, server = "", ...rest] = name.split("__");
  const action = rest.join(" ").replace(/_/g, " ").trim();
  const from = /^[0-9a-f-]{16,}$/i.test(server) ? "" : server.replace(/[_-]+/g, " ").trim();
  return [from, action].filter(Boolean).join(": ") || "connector";
}

export const STATE_LABELS = Object.freeze({
  egg: "Waiting to hatch", party: "Party!", sick: "Feeling sick", dizzy: "Dizzy", sad: "Oops",
  waiting: "Waiting for you", working: "Working", talking: "Talking", swarming: "Swarming", idle: "Thinking", asleep: "Asleep",
});

export const STATE_DETAILS = Object.freeze({
  sick: "An API error ended the turn", dizzy: "Going in circles: same call, same answer", sad: "That one failed",
  waiting: "Needs your go-ahead", party: "Something went right", asleep: "Finished its turn",
  swarming: "Helpers are still at work",
});

/** How many helpers are still out, for under "Swarming". */
export const helpersOut = count => (count === 1 ? "1 helper still at work" : count + " helpers still at work");

/** For under what he is doing when his turn is over and it still goes on, or so many things do. */
const goesOn = count => (count > 1 ? count + " things still running" : "In the background");
/** It has planned to go on by itself. */
const BREAK = Object.freeze({ label: "On a break", detail: "Goes on by itself later" });
/** He is done, though a server is still on: that is not something to wait for. */
const SERVING = "Server still on";
/** A turn you stopped is not done. */
export const STOPPED = "Stopped";

/** For a mate who has just come, before anything has happened. */
export const NEWCOMER = Object.freeze({ label: "Ready", detail: "Waiting for your next prompt" });

/** For one you have just designed, while his egg cracks. */
export const HATCHING = Object.freeze({ label: "Hatching", detail: "Something is moving in there" });

/** For one whose birthday it is: he waits for your next prompt with a cake. `age` is in years. */
export const birthdayNote = age => (age === 1 ? "1 year old today" : age + " years old today");

export const GOODBYE = "Bye";
/** What he says while he waves goodbye, by why he goes: you sent him home, you use him in another chat now, or you sent him home from there. */
export const GOODBYES = Object.freeze({ home: "Off home", away: "Off to your other chat", quiet: "Back when you write here" });

/** For under what he is doing, when another chat needs you: he looks that way. `who` are the names of the mates there. */
export const lookOver = who => (who.length === 1 ? who[0] + " needs you" : who.length + " others need you");

/** In the plugin, a turn that ended a while ago: what you want to know from another chat is that it is done, not that he sleeps. */
export const DONE = "Done";

/** In the plugin, a turn that an error ended: what stopped it, by the name Claude Code has for it, and what to do about that. */
const STOPPERS = Object.freeze({ rate_limit: "rate limit", overloaded: "Claude is busy", billing_error: "billing", authentication_failed: "sign in again", max_output_tokens: "reply too long" });
export const stoppedBy = cause => ({
  label: "Stopped: " + (STOPPERS[cause] || "API error"),
  detail: (cause === "rate_limit" ? "It hit a rate limit" : "An error ended the turn") + ". Write here to go on",
});

/** What a particular version of a state means, in words. Falls back to STATE_DETAILS. */
export const VARIANT_DETAILS = Object.freeze({
  calm: "Working out the next step", pondering: "Taking in your prompt", puzzling: "Piecing it together", restless: "Thinking hard about this one",
  patient: "Settled in for a long think", done: "Finished its turn", stopped: "You stopped it",
  nod: "You said no to that", relieved: "Made room in its context", birthday: "A year older today", goodbye: "Off home",
  aside: "A quick word on what it is doing", explain: "Explaining what it found", report: "Reporting back to you",
  wave: "Still waiting for you", impatient: "Really needs you now", question: "Asked you something",
  wince: "That one failed", crushed: "The tests failed", raincloud: "Several failures in a row",
  spinning: "Still going in circles",
  fever: "Another API error",
  cheer: "The tests passed", encore: "The tests passed again", committed: "Committed the changes", opened: "Opened a pull request", shipped: "Pushed the changes", victory: "Session finished cleanly",
  deep: "Fast asleep", night: "Session over",
});

/** The versions of idle that are not thinking, by what they are called instead. After the first two, the next move is the user's. */
const NOT_THINKING = Object.freeze({ done: "Your turn", stopped: "Your turn", nod: "OK", relieved: "Phew", birthday: NEWCOMER.label, goodbye: GOODBYE });

/** For your turn when the context is nearly full: that he finished, you can see. */
const STUFFED = "The context is nearly full";

const PREVIEW_NAMES = Object.freeze({
  egg: "Egg", idle: "Thinking", talking: "Talking", swarming: "Swarming", waiting: "Waiting", sad: "Oops",
  dizzy: "Dizzy", sick: "Sick", party: "Party", asleep: "Asleep",
});

/** Where the Preview menu puts the versions that are not what their state is called. */
const PREVIEW_GROUPS = Object.freeze({ done: "Your turn", stopped: "Your turn", nod: "Small moments", relieved: "Small moments", goodbye: "Small moments", birthday: "Easter eggs" });
const previewOf = state => VARIANTS[state].map(v => [`${state}::${v}`, `${PREVIEW_GROUPS[v] || PREVIEW_NAMES[state]}: ${v}`]);

const PREVIEW_TOOLS = Object.freeze({ Todo: "To-do list", Mcp: "Connector" });

/**
 * Poses offered by the Preview menu: [value, label]. A value is
 * "state:tool:variant", with an empty tool for everything but working.
 */
export const PREVIEWS = Object.freeze([
  ...["egg", "idle", "talking"].flatMap(previewOf),
  ...Object.entries(TOOL_VARIANTS).flatMap(([tool, variants]) => variants.map(v => [`working:${tool}:${v}`, `${PREVIEW_TOOLS[tool] || tool}: ${v}`])),
  ["working:Other:busy", "Other tool: busy"],
  ...["swarming", "waiting", "sad", "dizzy", "sick", "party", "asleep"].flatMap(previewOf),
]);

/** The longest "what it is working on" text, in characters: it has one line under the pet. */
export const DETAIL_MAX = 56;

const clip = (text, max = DETAIL_MAX) => text.length > max ? text.slice(0, max - 1).replace(/[\ud800-\udbff]$/, "").trimEnd() + "\u2026" : text;   // not half an emoji
const oneLine = text => String(text || "").replace(/\s+/g, " ").trim();

/** What passwords and keys look like, and what is left of them on screen. */
const SECRETS = [
  [/\b(\w*(?:key|token|secret|passw(?:or)?d|credentials?)\w*)=(?:"[^"]*"?|'[^']*'?|[^\s"'&;|)]+)/gi, "$1=\u2026"],
  [/(\s--?(?:password|passwd|token|secret|api-?key)[\s=]+)(?!\u2026)(?:"[^"]*"?|'[^']*'?|\S+)/gi, "$1\u2026"],
  [/\b(authorization:\s*\w+)\s+[^\s"'\u2026]+/gi, "$1 \u2026"],
  [/\b(bearer)\s+[\w.~+/=-]{16,}/gi, "$1 \u2026"],
  [/\b(?:sk-|gh[opsur]_|github_pat_|xox[a-z]-|AKIA|AIza|eyJ)[\w.-]{8,}/g, "\u2026"],
  [/(\b[a-z][a-z\d+.-]*:\/\/)[^\s/@]+@/gi, "$1"],
];
/** Text without the secrets in it. A command can have a password in it, and somebody may be looking over your shoulder. */
export const masked = text => SECRETS.reduce((left, [re, instead]) => left.replace(re, instead), String(text ?? ""));

/** A file path cut down to its last two parts: enough to recognise it, and no home folder on show. */
function shortPath(path) {
  const parts = path.split(/[\\/]+/).filter(Boolean);
  const tail = parts.length > 2 ? "\u2026/" + parts.slice(-2).join("/") : path;
  return tail.length > DETAIL_MAX ? "\u2026" + tail.slice(1 - DETAIL_MAX) : tail;
}

/** The first line of a shell command, without a leading "cd somewhere &&". More lines or a long line end in "...". */
function shortCommand(command) {
  const lines = String(command || "").split("\n").map(oneLine).filter(Boolean);
  const first = (lines[0] || "").replace(/^cd\s+\S+\s*(?:&&|;)\s*(?=\S)/, "");
  return lines.length > 1 ? clip(first, DETAIL_MAX - 2) + " \u2026" : clip(first);
}

/** A web address as site and page, without the query string (which can carry things not meant for the screen). */
function shortUrl(url) {
  const match = /^[a-z]+:\/\/([^/?#]+)([^?#]*)/i.exec(url);
  return clip(match ? match[1].replace(/^www\./, "") + (match[2] === "/" ? "" : match[2]) : url);
}

/**
 * What a tool call acts on, short enough for one line: a file's last two path
 * parts, a command's first line, a search in quotes. With `full`, the whole of
 * it on one line instead (for a tooltip).
 */
export function shortTarget(tool, target, full = false) {
  const shown = masked(target), text = oneLine(shown), family = toolFamily(tool);
  if (!text || family === "Todo" || family === "Mcp") return "";
  if (family === "Grep" || family === "WebSearch") return "\u201c" + (full ? text : clip(text, DETAIL_MAX - 2)) + "\u201d";
  if (full) return family === "WebFetch" ? text.replace(/[?#].*$/, "") : text;
  if (family === "Bash") return shortCommand(shown);
  if (family === "Read" || family === "Edit" || family === "Write") return shortPath(text);
  if (family === "WebFetch") return shortUrl(text);
  return clip(text);
}

/** A tool's own name as words: "EnterPlanMode" -> "enter plan mode". One-word names are left alone. */
function spoken(tool) {
  const words = String(tool).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().split(/\s+/);
  return words.length > 1 ? words.join(" ").toLowerCase() : words[0];
}

/** What the pet is doing with a tool: the phrase, and what it is doing it to. */
function doing(tool, target, full = false, kind = "", ships = "") {
  const family = toolFamily(tool), out = ["test", "friday"].includes(kind) ? "" : shipping(ships, AT_IT);
  if (!tool) return { label: STATE_LABELS.working, detail: "" };
  if (family === "Mcp") return { label: out || VERBS.Mcp, detail: String(tool).startsWith("mcp__") ? toolName(tool) : "" };
  const label = out ? out : OTHER_VERBS[tool] ? OTHER_VERBS[tool] : family === "Bash" ? COMMAND_VERBS[tool !== "Bash" ? "run" : COMMAND_VERBS[kind] ? kind : commandKind(target)]
    : VERBS[family] || "Using " + spoken(tool);
  return { label, detail: shortTarget(tool, target, full) };
}

/** The same as one line, for the log: "Reading src/cart.js", "Using git: git status", "Using github: create issue". */
function doingLine(tool, target, full = false, kind = "", ships = "") {
  const { label, detail } = doing(tool, target, full, kind, ships);
  if (!detail) return label;
  if (label === VERBS.Mcp) return "Using " + detail;
  return label + (RUNS_ON.includes(label) ? " " : ": ") + detail;
}

const lowerFirst = text => text.charAt(0).toLowerCase() + text.slice(1);
const permission = (tool, ships = "") => "your OK to " + (shipping(ships, TO_SHIP) || PERMISSIONS[toolFamily(tool)] || "use a tool");

/** What he waits for you to say: { detail, full }, or null where nothing is known but that he waits. */
function wanted({ tool, target, asking, question }) {
  const said = text => { const all = oneLine(masked(text)), short = clip(all); return { detail: short, full: short === all ? "" : all }; };
  if (question) return said(question);
  if (ASKS[tool]) return target && tool === "AskUserQuestion" ? said(target) : { detail: ASKS[tool], full: "" };
  if (!asking || !asking.tool) return null;
  if (asking.card) return { detail: CARD_WANTS[asking.card], full: "" };
  const what = shortTarget(asking.tool, asking.target, true), detail = "Wants " + permission(asking.tool, asking.ships);
  return { detail, full: what ? detail + ": " + what : "" };
}

/** The same in words that are always the same few, for other chats to show: never the question itself, nor what a tool is used on. "" where he does not wait. */
export function wantedBroadly({ state, tool, asking, question }) {
  if (state !== "waiting") return "";
  if (question || ASKS[tool]) return ASKS[tool] || ASKS.AskUserQuestion;
  return !asking || !asking.tool ? "" : asking.card ? CARD_WANTS[asking.card] : "Wants " + permission(asking.tool, asking.ships);
}

/**
 * Two lines for under the screen: what the pet is doing (`label`), and to what
 * (`detail`, kept short enough for one line). `full` is the detail before it
 * was shortened, for a tooltip; it is empty when nothing was cut.
 */
export function caption(view) {
  if (view.state === "working") {
    // The pose on screen says what kind of command it is (so a previewed pose is named for itself); failing that, the call's own kind.
    const kind = view.act && COMMAND_VERBS[view.act.variant] ? view.act.variant : view.kind;
    const { label, detail } = doing(view.tool, view.target, false, kind, view.ships || (view.act && view.act.variant));
    if (view.left > 0) return { label: label === VERBS.Bash ? "Running a command" : label, detail: goesOn(view.left), full: "" };
    const whole = shortTarget(view.tool, view.target, true);
    // Calls made at once: the newest is shown, and the rest are counted.
    const more = view.others > 0 ? "+" + view.others + " more at once" : "";
    const withMore = text => text && more ? text + " (" + more + ")" : text || more;
    return { label, detail: withMore(detail), full: whole === detail ? "" : withMore(whole) };
  }
  const variant = view.act && view.act.variant;
  const facts = view.facts || {};
  // The longer it takes you, the more he insists; but what he wants he goes on saying, or you would have to go and look.
  const want = view.state === "waiting" ? wanted(view) : null;
  if (want) return { label: variant === "question" ? STATE_LABELS.waiting : VARIANT_DETAILS[variant] || STATE_LABELS.waiting, ...want };
  if (view.state === "swarming" && view.babies > 0) return { label: STATE_LABELS.swarming, detail: helpersOut(view.babies), full: "" };
  if (view.state === "asleep" && facts.wakes) return { ...BREAK, full: "" };
  if (view.state === "asleep" && facts.stopped) return { label: STATE_LABELS.asleep, detail: VARIANT_DETAILS.stopped, full: "" };
  if (view.state === "idle" && NOT_THINKING[variant]) return { label: NOT_THINKING[variant], detail: variant !== "done" ? VARIANT_DETAILS[variant] : view.stuffed ? STUFFED : facts.serving ? SERVING : VARIANT_DETAILS.done, full: "" };
  if (view.state === "party") {
    const tests = facts.partyCause === "tests" && facts.crowned ? facts.passed + " test runs passed in this session" : "";
    return { label: STATE_LABELS.party, detail: tests || (["committed", "opened", "shipped"].includes(variant) && shipping(facts.partyCause, SHIPPED)) || VARIANT_DETAILS[variant] || STATE_DETAILS.party, full: "" };
  }
  if (view.state === "sad" && variant === "wince" && shipping(facts.sadCause, UNSHIPPED)) return { label: STATE_LABELS.sad, detail: shipping(facts.sadCause, UNSHIPPED), full: "" };
  if (view.state === "sick" && facts.sickCause === "rate_limit") {
    return { label: STATE_LABELS.sick, detail: variant === "fever" ? "Hit the rate limit again" : "Hit a rate limit, so the turn stopped", full: "" };
  }
  if (variant === "pondering" && facts.isYours === false) return { label: STATE_LABELS.idle, detail: VARIANT_DETAILS.calm, full: "" };   // nobody wrote him anything
  return { label: STATE_LABELS[view.state] || "", detail: VARIANT_DETAILS[variant] || STATE_DETAILS[view.state] || "", full: "" };
}

/**
 * The caption for a small screen, in two parts, since each has a line of its own there (see .doing in
 * styles.css). There, a pet who waits for you has a flag that says so, so what he wants is all there is to add.
 */
export function tileCaption(view) {
  const { label, detail } = caption(view);
  return view.state === "waiting" && detail ? { state: detail, detail: "" } : { state: label, detail };
}

/**
 * One log line for an event, or null for events not worth a line: things said
 * mid-turn, and calls that simply worked (their start already has a line).
 * Paths and commands are shortened to fit; `{ full: true }` gives the whole
 * line instead (for a tooltip).
 */
export function describeEvent(e, { full = false } = {}) {
  switch (e.type) {
    case "session_start": return "Session started";
    case "assistant_text": return e.final ? "Reported back to you" : null;
    case "prompt":
      if (e.from === "agent") return "Another agent sent instructions";
      if (e.from === "task") return "Something in the background had news";
      return e.command ? "You ran a slash command" : e.queued ? "You sent a message mid-turn" : "You sent a prompt";
    case "tool_start": return ASKS[e.tool] || doingLine(e.tool || "a tool", e.target, full, e.kind, e.ships);
    case "tool_end": {
      if (ASK_TOOLS.includes(e.tool)) return "You answered";
      if (e.rejected) return "You said no to that";
      const tests = isTestRun(e.tool, e.target, e.kind);
      if (e.cancelled) return "Cut short: " + lowerFirst(doingLine(e.tool || "a tool", e.target, full, e.kind, e.ships));
      if (e.later) return "Goes on in the background";
      if (e.ok === false) return (e.blame ?? (tests ? "tests" : "")) === "tests" ? "The tests failed" : shipping(e.blame, UNSHIPPED) || "Failed: " + lowerFirst(doingLine(e.tool || "a tool", e.target, full, e.kind, e.ships));
      return shipping(e.ships, SHIPPED) || (tests ? "The tests passed" : null);
    }
    case "waiting": return e.done ? null : e.card ? CARD_WANTS[e.card] : e.tool ? "Asked for " + permission(e.tool, e.ships) : "Asked for your go-ahead";
    case "compact": return "Context compacted to make room";
    case "turn_end": return e.interrupted ? "You stopped it" : e.question ? "Asked you: " + (full ? oneLine(masked(e.question)) : clip(oneLine(masked(e.question)))) : e.helpers > 0 ? "Finished its turn, with " + lowerFirst(helpersOut(e.helpers)) : e.jobs ? "Finished its turn, and goes on in the background" : "Finished its turn";
    case "jobs": return e.jobs ? null : "What went on in the background has ended";
    case "helpers": return e.count > 0 ? null : "Its helpers have finished";
    case "error": return e.reason === "rate_limit" ? "Hit a rate limit" : "An API error stopped the turn";
    case "session_end": return "Session ended";
    default: return null;
  }
}

/* ---- live mode ---- */

/** What the session panel says while a running session is being followed. */
export const LIVE = Object.freeze({
  connecting: "Connecting to Shellmate's server\u2026",
  noServer: "Live mode needs Shellmate's own server. Run npm start in the project folder and open the link it prints. Trying again\u2026",
  needsLink: "Live mode needs the full link that npm start printed, the one with #key= in it. It is new each time the server starts: open the latest one.",
  lost: "Lost the connection to Shellmate's server. Trying again\u2026",
  notInstalled: "Listening, but Claude Code has not been told to post to Shellmate yet. In the project folder, run: npm run live:install",
  demo: "A demo with made-up sessions. Click a pet to open him. The buttons work, but nothing leaves this page.",
  noWindow: "This browser would not open a window for the pets. Allow pop-ups for this page and try again.",
  quiet: "Listening. Nothing yet: send a prompt in Claude Code and your pet wakes up.",
  following: (count, all) => "Following " + (count > 1 ? count + " Claude Code sessions as they run." : "a Claude Code session as it runs.") + (all ? " Click a pet to open him." : ""),
});

/** The button that leads back to the dashboard, with how many of the others are waiting for you. */
export const dashboardLabel = waiting => "Dashboard" + (waiting ? " · " + waiting + (waiting > 1 ? " need you" : " needs you") : "");

/** The buttons under a question the pet is passing on. */
export const ASK_BUTTONS = Object.freeze({ allow: "Allow once", deny: "Deny", send: "Send answer", pass: "Answer in Claude Code" });

/** Read out by a screen reader when somebody other than the pet on screen starts waiting for you; `what` as askTitle has it. */
export const needsYouNote = (name, what = "") => name + " needs you." + (what ? " " + what + "." : "");

/** What a pending request is, in a line: "Wants your OK to run a command", "Asked you a question"; and in which project, if given. */
export function askTitle(ask, project = "") {
  return (ask.kind === "question" ? ASKS.AskUserQuestion : "Wants " + permission(ask.tool, ask.ships)) + (project ? " in " + project : "");
}

/** Read out by a screen reader when the pet on screen asks: what, and where the buttons are. */
/** The button that puts the pets in a small window of their own, and takes them back: what it says, and what a click does. */
export const POP_OUT = Object.freeze({ out: ["Pop out", "Show the pets in a small window of their own"], back: ["Put back", "Close the small window"] });

export const askSpoken = title => title + ". Answer beside the pet, or in Claude Code.";

/** A click the server did not take. */
export const ASK_FAILED = "That did not get through. Try again, or answer in Claude Code.";

/** The small print under the buttons: whether the last click failed, what cannot be judged from here, and when Claude Code takes the question back. */
export function askNote(ask, secondsLeft, failed = false) {
  const parts = failed ? [ASK_FAILED] : [];
  if (ask.kind === "permission" && !ask.complete) parts.push("This is too long to show in full, so it can only be allowed in Claude Code.");
  parts.push(secondsLeft > 0 ? "Claude Code asks you itself in " + secondsLeft + " s." : "Claude Code is asking you itself now.");
  return parts.join(" ");
}

/** What the "answer here" switch does, for the hint under it. `seconds` is how long a question is held; 0 when the server has it turned off. */
export function answerHint(seconds) {
  if (!(seconds > 0)) return "Turned off on this server (SHELLMATE_ANSWER_SECONDS=0). The pet shows that Claude Code is waiting; you answer there.";
  return "Off, the pet only shows that Claude Code is waiting for you. On, a prompt is held for up to " + seconds +
    " seconds for your click; after that, or if this page is closed, Claude Code asks as it always does. Nothing is ever approved for you.";
}

/* ---- the plugin ---- */

/** What can come after /shellmate. On, off and dashboard work there too, but have commands of their own, such as /shellmate-on. */
export const COMMAND_WORDS = Object.freeze(["design", "hide", "ask", "always"]);

/** What the plugin says (hooks/register.tsx). The answers are buttons under the question. */
export const PLUGIN = Object.freeze({
  command: "Bring your Shellmate into this chat. While Claude is working, leave out the slash",
  commandOn: "Turn Shellmate on in every chat, asking or not as before", commandOff: "Turn Shellmate off in every chat",
  commandBoard: "See all your chats beside this one, and what each is doing",
  question: "Want a Shellmate?",
  pitch: "Design one, and he will act out what Claude is doing in each chat.",
  ask: name => "Bring " + name + " into this chat?", asking: isBusy => (isBusy ? "He is working in another chat, and will leave it to come here." : "He will act out what Claude is doing."), elsewhere: "He is in another chat, and comes here when you write.", someone: "Someone else", always: "Always bring him",
  swapping: "Who should be here?",
  bring: name => "Bring " + name, atWork: "Working", busy: label => label + ". He is working in another chat, and will leave it", designFirst: "Design your Shellmate", designNew: "Design a new one",
  close: "Close Shellmate in this chat", bringOne: "Bring one in", bringHere: "Bring a Shellmate into this chat", neverAsk: "Never ask again", keep: name => "Keep " + name, more: count => "+" + count + " more",
  designing: "Design your Shellmate", editing: name => "Change " + name + "'s look",
  name: "Name", chosen: label => label + ", chosen", surprise: "Surprise me", back: "Back", cancel: "Cancel", hatch: "Hatch", save: "Save",
  preview: "What your Shellmate looks like so far", egg: "An egg, waiting",
  menu: (name, isOpen) => name + (isOpen ? ": hide what you can do" : ": show what you can do"), edit: "Change look", editOne: "Edit", swap: "Swap", hide: "Send home", fullness: "Context used",
  needsYou: "Needs you", mine: (name, needsYou) => (needsYou ? name + " needs you" : name), line: (name, label) => name + ": " + label,
  others: "In other chats", who: name => name + " ·",
  moreChats: (count, needing, isOpen) => `${count} more ${count === 1 ? "chat" : "chats"}${needing ? `, ${needing} ${needing === 1 ? "needs" : "need"} you` : ""}: ${isOpen ? "hide them" : "show them"}`,
  noMate: "An egg: no Shellmate is in this chat",
  sendOff: (name, where) => (name ? `Send ${name} home. He` : `Send the egg in ${where} home. It`) + " is back when you write there",
  needing: count => count + (count === 1 ? " needs you" : " need you"),
  goTo: (where, name, label) => `${where}. ${name ? name + ": " : ""}${label}. Go to this chat`, noWay: "Shellmate could not open that chat.", notSaved: "Shellmate could not save your mates.",
  board: "All your chats", boardTitle: "All chats", boardOpen: "All your chats are in the panel beside this one.", boardNowhere: "This window has no room for a panel. The dashboard opens in the Claude desktop app.",
  groups: Object.freeze({ needs: "Needs you", working: "Working", done: "Done", ready: "Ready" }), here: "This chat",
  // How long it has been so. Those who are done say when that was.
  lasted: (minutes, isDone) => (minutes < 0 ? "" : minutes < 1 ? (isDone ? "just now" : "< 1 min") : (minutes < 60 ? minutes + " min" : Math.floor(minutes / 60) + " h") + (isDone ? " ago" : "")),
  boardOff: "Shellmate is off, so there is nothing to see here.", turnOn: "Turn it on",
  boardNew: "Once you have a Shellmate, your chats show up here, and what each one is doing.",
  boardEmpty: "No chat is at work. They show up here when you use them, and leave after 15 quiet minutes.",
  stopped: VARIANT_DETAILS.stopped,
  atAGlance: (count, group) => count + " " + { needs: count === 1 ? "needs you" : "need you", working: "working", done: "done", ready: "ready" }[group],
  nobody: "No Shellmate is in this chat. /shellmate brings one in.",
  left: name => (name || "Your Shellmate") + " was sent home from this chat. /shellmate brings him back, and /shellmate-off turns Shellmate off everywhere.",
  on: "Shellmate is on, and asks in each new chat.",
  willCome: "Your Shellmate now comes to every chat by himself. /shellmate ask makes him ask again.",
  off: "Shellmate is off in every chat. Type /shellmate-on to turn it on again.",
  look: "Look above the message box.", tryAgain: "Shellmate could not do that just now. Try it once more.",
  // Claude Code puts "Prompt dropped by a hook:" before it.
  taken: said => said + " That message was for Shellmate, so Claude did not see it.",
  desktopOnly: "Shellmates live in the Claude desktop app. This chat is not open there.",
  unknown: what => `Shellmate does not know "${what}". Try /shellmate, or with one of these after it: ${COMMAND_WORDS.join(", ")}. /shellmate-on and /shellmate-off turn it on and off, and /shellmate-dashboard shows all your chats.`,
});

/** 83000 -> "1:23"; 3725000 -> "1:02:05" */
export function formatClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), two = n => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? h + ":" + two(m) + ":" + two(s % 60) : m + ":" + two(s % 60);
}
