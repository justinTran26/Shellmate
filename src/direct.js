/**
 * The director: picks which version of an animation plays, from what the
 * session is actually doing. Nothing here is random, so the same moment of the
 * same session always looks the same, and every difference on screen means
 * something. Pure logic, no drawing.
 */
import { commandKind, fileKind, toolFamily } from "./rules.js";

/** Every version of every state, in the order the Preview menu lists them. */
export const VARIANTS = Object.freeze({
  egg: ["egg"],
  idle: ["calm", "pondering", "puzzling", "restless", "patient", "nod", "relieved", "done", "stopped", "birthday", "goodbye"],
  talking: ["aside", "explain", "report"],
  swarming: ["buzz", "hive"],
  waiting: ["notice", "wave", "impatient", "question"],
  sad: ["wince", "crushed", "raincloud"],
  dizzy: ["woozy", "spinning"],
  sick: ["thermometer", "fever"],
  party: ["cheer", "encore", "committed", "opened", "shipped", "victory"],
  asleep: ["nap", "deep", "night"],
});

/** What he does while something is on its way out of the door, by what the call ships (see shipKind in rules.js). */
const SHIPPING = Object.freeze({ commit: "commit", push: "push", release: "push", pr: "pr", merge: "merge", join: "merge" });
const SHIPPING_VARIANTS = [...new Set(Object.values(SHIPPING))];

/** Versions of the working pose, per tool family (see toolFamily in rules.js). Others get "busy". */
export const TOOL_VARIANTS = Object.freeze({
  Read: ["code", "docs", "data"],
  Edit: ["diff"], Write: ["pencil"],
  Bash: ["run", "test", "git", "install", "friday", ...SHIPPING_VARIANTS],
  Grep: ["magnifier"], Glob: ["folders"],
  WebSearch: ["globe"], WebFetch: ["download"],
  Agent: ["helper"], Todo: ["checklist"], Mcp: ["plug", ...SHIPPING_VARIANTS],
});

/**
 * Thinking steps up with how long a pause really lasts. In this project's own sessions half of all thinking time was past
 * the first of these and a tenth past the last, and hardly any past a minute: a step later than that would never be seen.
 */
export const PUZZLE_MS = 10000;           // about one pause in five lasts this long,
export const LONG_THINK_MS = 30000;       // one in fourteen this long: a hard think,
export const SETTLE_IN_MS = 45000;        // and one in twenty-five this long
export const PUZZLING_AFTER_MS = 2500, RESTLESS_AFTER_MS = 4000, PATIENT_AFTER_MS = 8000;   // the same in a replay, where the real length of the pause is not known
export const WAVE_AFTER_MS = 3000;        // waiting this long for the user
export const IMPATIENT_AFTER_MS = 6000;
export const SPINNING_AFTER_MS = 4000;    // dizzy this long
export const DEEP_SLEEP_AFTER_MS = 6000;
export const LONG_REPLY_TOKENS = 40;      // a remark this long (a couple of sentences; about one in five is) is an explanation, not an aside
export const RAINCLOUD_STREAK = 3;        // failures in a row
export const SWARM_HIVE = 3;              // helpers at work in the background from which it is a hive
export const SWITCH_MIN_MS = 600;         // a version that would show for less than this before the state ends is not switched to

/**
 * How long a state has to last before it steps up to its next version. A replay
 * squeezes time, so its thresholds are a few seconds; a live session runs in
 * real time, where six seconds of waiting is nothing and a minute is a while.
 */
export const REPLAY_TIMING = Object.freeze({
  puzzling: PUZZLING_AFTER_MS, restless: RESTLESS_AFTER_MS, patient: PATIENT_AFTER_MS, wave: WAVE_AFTER_MS, impatient: IMPATIENT_AFTER_MS, spinning: SPINNING_AFTER_MS, deepSleep: DEEP_SLEEP_AFTER_MS,
});
export const LIVE_TIMING = Object.freeze({
  puzzling: PUZZLE_MS, restless: LONG_THINK_MS, patient: SETTLE_IN_MS,   // the pause is being lived through, so "really was long" and "has lasted" are the same thing
  wave: 15000, impatient: 60000, spinning: 20000, deepSleep: 300000,
});

function workingVariant({ tool, target, kind, ships }, f) {
  const family = toolFamily(tool);
  if (family === "Read") return fileKind(target);
  if (tool === "Bash" && ships === "push" && f.isFriday) return "friday";   // brave
  const command = family !== "Bash" ? "" : TOOL_VARIANTS.Bash.includes(kind) ? kind : commandKind(target);
  if ((command || family === "Mcp") && command !== "test" && Object.hasOwn(SHIPPING, ships || "")) return SHIPPING[ships];   // tests come first
  if (command) return command;
  return (TOOL_VARIANTS[family] || ["busy"])[0];
}

/**
 * The longer a think, the further along he is with it: from the start when its real length is known, and after so much
 * silence when it is not. A short one depends on whether anything has happened since the prompt: if not, he is still
 * taking that in.
 */
function thinkingVariant(f, timing, lasted) {
  const isPast = (real, after) => (f.pause > 0 ? f.pause >= real : lasted(after));
  if (isPast(SETTLE_IN_MS, timing.patient)) return "patient";
  if (isPast(LONG_THINK_MS, timing.restless)) return "restless";
  if (isPast(PUZZLE_MS, timing.puzzling)) return "puzzling";
  return f.turnTools === 0 ? "pondering" : "calm";
}

/** What is celebrated, where it is not the tests. A commit is packed and ready; the rest has left. */
const PARTIES = Object.freeze({ end: "victory", commit: "committed", join: "committed", push: "shipped", pr: "opened", merge: "shipped", release: "shipped" });

/**
 * What he has on his head besides, or in place of, the hat you gave him: one of COSTUMES in wardrobe.js, or "".
 * Like everything he does it comes from facts: how the tests went, and what the clock and the calendar say.
 */
export function wearing({ state, facts = {} }) {
  if (facts.crowned) return "crown";
  if (state === "asleep" && facts.isLate) return "nightcap";
  return facts.isDecember ? "festive" : "";
}

/**
 * @param {{ state: string, tool?: string, target?: string, kind?: string, ships?: string, facts?: object }} view a player snapshot.
 *   Besides the pet's own facts (see Pet.facts), a replay adds two that only it can know:
 *   facts.left, ms until the next event, and facts.pause, how long the current pause really lasted.
 * @param {object} [timing] REPLAY_TIMING (the default) or LIVE_TIMING
 * @returns {{ variant: string, since: number }} variant: one of VARIANTS / TOOL_VARIANTS; since: ms in this state
 */
export function direct(view, timing = REPLAY_TIMING) {
  const f = view.facts || {};
  const since = f.since || 0;
  // Whether the state has lasted `ms`. In a replay the next event is known, so a step up that
  // would only flash by before the state ends is skipped: every version shown gets time to be seen.
  const lasted = ms => since >= ms && (!(f.left >= 0) || since + f.left >= ms + SWITCH_MIN_MS);
  let variant;
  switch (view.state) {
    case "working": variant = workingVariant(view, f); break;
    // First what just happened to him: you said no, or room was made in the context. Then, live, a turn that has ended
    // leaves him up for a while before he dozes off: his work is done, or you stopped it.
    case "idle": variant = f.refused ? "nod" : f.relieved ? "relieved" : f.resting ? (f.stopped ? "stopped" : "done") : thinkingVariant(f, timing, lasted); break;
    // The last word of a turn is a report back to the user; before that, it is talking as it goes.
    case "talking": variant = f.reporting ? "report" : f.said >= LONG_REPLY_TOKENS ? "explain" : "aside"; break;
    // One or two helpers out, or a crowd of them.
    case "swarming": variant = view.babies >= SWARM_HIVE ? "hive" : "buzz"; break;
    // Asked in the middle of its work, it cannot go on without you. A question at the end of a turn can wait: he holds it up and leaves you be.
    case "waiting": variant = f.asked ? "question" : lasted(timing.impatient) ? "impatient" : lasted(timing.wave) ? "wave" : "notice"; break;
    case "sad": variant = f.failStreak >= RAINCLOUD_STREAK ? "raincloud" : f.sadCause === "tests" ? "crushed" : "wince"; break;
    case "dizzy": variant = f.dizzyCount >= 2 || lasted(timing.spinning) ? "spinning" : "woozy"; break;
    case "sick": variant = f.errors >= 2 ? "fever" : "thermometer"; break;
    case "party": variant = PARTIES[f.partyCause] ?? (f.passed >= 2 ? "encore" : "cheer"); break;
    case "asleep": variant = f.ended ? "night" : lasted(timing.deepSleep) ? "deep" : "nap"; break;
    default: variant = "egg";
  }
  return { variant, since };
}
