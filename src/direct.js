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
  idle: ["calm", "pondering", "restless"],
  talking: ["aside", "explain", "report"],
  swarming: ["buzz", "hive"],
  waiting: ["notice", "wave", "impatient"],
  sad: ["wince", "crushed", "raincloud"],
  dizzy: ["woozy", "spinning"],
  sick: ["thermometer", "fever"],
  party: ["cheer", "encore", "victory"],
  asleep: ["nap", "deep", "night"],
});

/** Versions of the working pose, per tool family (see toolFamily in rules.js). Others get "busy". */
export const TOOL_VARIANTS = Object.freeze({
  Read: ["code", "docs", "data"],
  Edit: ["diff"], Write: ["pencil"],
  Bash: ["run", "test", "git", "install"],
  Grep: ["magnifier"], Glob: ["folders"],
  WebSearch: ["globe"], WebFetch: ["download"],
  Agent: ["helper"], Todo: ["checklist"], Mcp: ["plug"],
});

export const RESTLESS_AFTER_MS = 4000;    // thinking this long without an event, when the real length of the pause is not known
export const LONG_THINK_MS = 20000;       // a pause that really lasted this long was a hard think (about one pause in eight does)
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
  restless: RESTLESS_AFTER_MS, wave: WAVE_AFTER_MS, impatient: IMPATIENT_AFTER_MS, spinning: SPINNING_AFTER_MS, deepSleep: DEEP_SLEEP_AFTER_MS,
});
export const LIVE_TIMING = Object.freeze({
  restless: LONG_THINK_MS,   // the pause is being lived through, so "really was long" and "has lasted" are the same thing
  wave: 15000, impatient: 60000, spinning: 20000, deepSleep: 300000,
});

function workingVariant(tool, target, kind) {
  const family = toolFamily(tool);
  if (family === "Read") return fileKind(target);
  if (family === "Bash") return TOOL_VARIANTS.Bash.includes(kind) ? kind : commandKind(target);
  return (TOOL_VARIANTS[family] || ["busy"])[0];
}

/**
 * @param {{ state: string, tool?: string, target?: string, kind?: string, facts?: object }} view a player snapshot.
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
    case "working": variant = workingVariant(view.tool, view.target, view.kind); break;
    // A long think is restless from the start when its real length is known, and after a silence when it is not.
    // Otherwise: nothing has happened since the prompt, so it is still taking that in; or it is mid-turn and calm.
    // Live, a turn that has ended leaves it resting (calm) for a while before it dozes off.
    case "idle": variant = f.resting ? "calm" : (f.pause > 0 ? f.pause >= LONG_THINK_MS : lasted(timing.restless)) ? "restless" : f.turnTools === 0 ? "pondering" : "calm"; break;
    // The last word of a turn is a report back to the user; before that, it is talking as it goes.
    case "talking": variant = f.reporting ? "report" : f.said >= LONG_REPLY_TOKENS ? "explain" : "aside"; break;
    // One or two helpers out, or a crowd of them.
    case "swarming": variant = view.babies >= SWARM_HIVE ? "hive" : "buzz"; break;
    case "waiting": variant = lasted(timing.impatient) ? "impatient" : lasted(timing.wave) ? "wave" : "notice"; break;
    case "sad": variant = f.failStreak >= RAINCLOUD_STREAK ? "raincloud" : f.sadCause === "tests" ? "crushed" : "wince"; break;
    case "dizzy": variant = f.dizzyCount >= 2 || lasted(timing.spinning) ? "spinning" : "woozy"; break;
    case "sick": variant = f.errors >= 2 ? "fever" : "thermometer"; break;
    case "party": variant = f.partyCause === "end" ? "victory" : f.passed >= 2 ? "encore" : "cheer"; break;
    case "asleep": variant = f.ended ? "night" : lasted(timing.deepSleep) ? "deep" : "nap"; break;
    default: variant = "egg";
  }
  return { variant, since };
}
