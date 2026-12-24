/**
 * The pet's brain: consumes normalized events and answers "what state at time t?".
 * Pure logic, no drawing and no DOM. See PLAN.md section 5 for the rules.
 */
import { ASK_TOOLS, CROWN_EVERY, LoopDetector, NOD_MS, PARTY_MS, RELIEF_MS, SAD_MS, isTestRun, talkMs, toolFamily } from "./rules.js";

export { PARTY_MS, SAD_MS, TALK_MAX_MS, TALK_MIN_MS, TALK_MS_PER_TOKEN } from "./rules.js";

/** Every state the pet can be in. Earlier entries win when several apply. */
export const STATES = Object.freeze([
  "egg", "waiting", "party", "sick", "dizzy", "sad", "working", "talking", "swarming", "idle", "asleep",
]);

/** Mood starts full. Each failed call knocks this much off, */
export const MOOD_DROP = 0.25;
/** each call that works puts this much back, */
export const MOOD_LIFT = 0.05;
/** and a passing test run this much. */
export const MOOD_CHEER = 0.25;
/** Energy drains towards the session's token total, or this many tokens if the session spent fewer: a short session does not wear the pet out. */
export const MIN_BUDGET = 100000;

export class Pet {
  /**
   * @param {number} budget total tokens in the session; energy drains towards it
   * @param {{ dozeAfter?: number }} [options] dozeAfter: ms it stays up, resting, after a turn ends before it falls
   *   asleep. 0 in a replay, where time is squeezed and it dozes off at once; live mode gives it a real pause.
   */
  constructor(budget = 1, { dozeAfter = 0 } = {}) { this.dozeAfter = dozeAfter; this.reset(budget); }

  reset(budget) {
    if (budget !== undefined) this.budget = budget;
    this.hatchedAt = -1; this.ended = false; this.turnActive = false;
    this.sick = false; this.dizzy = false;
    this.partyUntil = -1; this.sadUntil = -1; this.talkUntil = -1; this.talkSince = 0; this.lastTurnEnd = 0; this.stopped = false;
    this.stack = []; this.asks = []; this.loops = new LoopDetector(); this.mood = 1;
    this.fullness = 0; this.spent = 0; this.babies = 0;
    this.swarm = 0; this.swarmSince = 0; this.swarmEnd = 0;   // helpers still at work in the background, whose turn it is or not
    this.jobs = [];         // commands and watches still going on in the background: { tool, target, kind }
    this.serving = false;   // a server was left on, which nobody waits for
    this.wakes = false;     // it goes on by itself later
    this.isYours = true;    // you wrote the prompt this turn began with: not another agent, nor something in the background that had news
    this.passed = 0; this.failed = 0; this.dizzyCount = 0;
    // Facts the director uses to choose between versions of an animation.
    this.lastEventAt = 0; this.quietSince = 0; this.waitingSince = 0; this.sickSince = 0; this.dizzySince = 0;
    this.failStreak = 0; this.errors = 0; this.turnTools = 0; this.said = 0; this.reporting = false;
    this.sadCause = ""; this.partyCause = ""; this.sickCause = "";
    this.question = "";   // what the turn that is over ended with asking you
    this.refusedAt = -Infinity; this.compactedAt = -Infinity;   // when you last said no, and when room was last made in the context
    this.crowned = false;   // that last test run was a round number of them: until you write again he wears a crown
  }

  get hatched() { return this.hatchedAt >= 0; }

  /** The tool call currently running, if any: { tool, target, t, ... }. With several at once, the newest. */
  get active() { return this.stack.length ? this.stack[this.stack.length - 1] : null; }

  /** What still goes on in the background when his turn is over, if anything: the newest of it. */
  get left() { return this.turnActive || this.ended ? null : this.jobs.at(-1) ?? null; }

  /** True while something is waiting on the user: a question, a plan to approve, a permission request. */
  get waiting() { return this.asks.length > 0; }

  /** What it is waiting on the user for, if anything: { tool, target, ships, card }. The tool is empty when the request did not say. */
  get asking() { return this.asks.length ? this.asks[this.asks.length - 1] : null; }

  feed(e) {
    const t = e.t;
    if (typeof e.contextUsed === "number" && !e.agentId) this.fullness = Math.max(0, Math.min(1, e.contextUsed));
    if (e.tokens > 0) this.spent += e.tokens;
    this.lastEventAt = t;
    // A helper's own steps are counted above, and otherwise change nothing the pet shows.
    if (e.agentId && e.type !== "subagent_start" && e.type !== "subagent_end") return;
    let seen = true;   // whether this event changed what is on screen
    switch (e.type) {
      case "assistant_text": {
        // The agent said something to the user, so the pet talks: longer for a longer reply.
        const size = e.out ?? e.tokens ?? 0;
        if (size > 0) {
          this.said = size; this.reporting = Boolean(e.final); this.talkSince = t;
          this.talkUntil = t + talkMs(size);
        } else seen = false;
        break;
      }
      case "session_start":
        this.#wake(t);
        break;
      case "prompt":
        this.#wake(t);
        this.sick = false; this.asks = []; this.dizzy = false; this.question = "";
        this.loops.reset(); this.turnTools = 0; this.crowned = false; this.refusedAt = -Infinity;
        this.isYours = !e.from;
        this.talkUntil = Math.min(this.talkUntil, t);   // the user has the floor now
        break;
      case "tool_start": {
        this.#wake(t);
        // Any request that did not say which call it was for is settled by the agent moving on; so is this call's own.
        this.asks = this.asks.filter(a => a.id !== undefined && a.id !== e.id);
        this.talkUntil = Math.min(this.talkUntil, t);   // done talking, on with the work
        const tool = e.tool || "Tool", target = e.target || "";
        this.stack.push({ tool, target, t, id: e.id, key: e.key, kind: e.kind, ships: e.ships });
        this.turnTools++;
        // A question or a plan put to the user: nothing moves until they answer.
        if (ASK_TOOLS.includes(tool)) { this.#ask(t, { id: e.id, tool, target }); break; }
        if (toolFamily(tool) === "Agent") this.babies++;
        const looping = this.loops.record(tool, target, e.key);
        if (looping && !this.dizzy) { this.dizzyCount++; this.dizzySince = t; }
        this.dizzy = looping;
        break;
      }
      case "tool_end": {
        const done = this.#finish(e);
        this.asks = this.asks.filter(a => a.id !== e.id || (a.id === undefined && a.tool !== done.tool));
        if (ASK_TOOLS.includes(done.tool)) break;   // an answer, whatever it was, is not a failure
        if (toolFamily(done.tool) === "Agent" && this.babies > 0) this.babies--;
        // The user said no, or the call was cut short: nothing went wrong, and nothing was learned.
        if (e.rejected) this.refusedAt = t;
        if (e.rejected || e.cancelled) break;
        // The same call came back with a different answer: it was checking on something, not going in circles.
        if (this.loops.answer(done.tool, done.target, done.key, e.result)) this.dizzy = false;
        if (e.later) break;   // it goes on in the background, so nothing has passed or gone out yet
        const tests = isTestRun(done.tool, done.target, done.kind || e.kind);
        if (e.ok === false) {
          this.sadUntil = t + SAD_MS; this.failed++; this.failStreak++; this.sadCause = (e.blame ?? (tests ? "tests" : done.ships)) || "tool";
          this.mood = Math.max(0, this.mood - MOOD_DROP);
        } else {
          this.failStreak = 0;
          this.mood = Math.min(1, this.mood + (tests ? MOOD_CHEER : MOOD_LIFT));
          if (tests) { this.partyUntil = t + PARTY_MS; this.passed++; this.partyCause = "tests"; this.crowned ||= this.passed % CROWN_EVERY === 0; }
          // Tests that passed on the way to a commit are part of it: what he celebrates is that it is out of the door.
          if (e.ships) { this.partyUntil = t + PARTY_MS; this.partyCause = e.ships; }
        }
        break;
      }
      case "subagent_start": this.babies++; break;
      case "subagent_end": if (this.babies > 0) this.babies--; break;
      case "waiting":
        // Live mode says when a wait is over (the user answered) without the call itself having ended yet.
        if (e.done) this.asks = this.asks.filter(a => a.id !== e.id);
        else this.#ask(t, { id: e.id, tool: e.tool || "", target: e.target || "", ships: e.ships || "", card: e.card || "" });
        break;
      case "compact": if (typeof e.contextUsed !== "number") this.fullness *= 0.3; this.compactedAt = t; seen = false; break;
      case "turn_end":
        this.#rest(t);
        this.stopped = Boolean(e.interrupted);
        this.question = e.question || "";
        // Live says how many helpers are still out. A replay does not know, and the count stands as it was.
        if (e.helpers !== undefined) this.#send(t, e.helpers);
        this.#leave(t, e);
        break;
      // Live only: something else in the background has ended.
      case "jobs": this.#leave(t, e); break;
      // Live only: a helper in the background has finished, or the count was found to be different.
      case "helpers": this.#send(t, e.count); break;
      case "error":
        this.#rest(t);
        this.sick = true; this.sickSince = t; this.errors++; this.sickCause = e.reason || "";
        break;
      case "session_end":
        this.#rest(t);
        this.ended = true; this.swarm = 0;
        if (!this.sick) { this.partyUntil = t + PARTY_MS; this.partyCause = "end"; }
        break;
      default: seen = false;
    }
    if (seen) this.quietSince = t;
  }

  #wake(t) {
    if (!this.hatched) this.hatchedAt = t;
    this.turnActive = true;
  }

  /** So many helpers are at work in the background now. */
  #send(t, count) {
    const swarm = Number.isInteger(count) && count > 0 ? count : 0;
    if (swarm && !this.swarm) this.swarmSince = t;
    if (!swarm && this.swarm) this.swarmEnd = t;
    this.swarm = swarm;
  }

  /** This goes on in the background now. When it ends he has something to finish, as with a helper who comes back. */
  #leave(t, { jobs = [], serving = false, wakes = false }) {
    if (this.jobs.length && !jobs.length) this.swarmEnd = t;
    this.jobs = jobs; this.serving = serving; this.wakes = wakes;
  }

  #ask(t, ask) {
    if (!this.asks.length) this.waitingSince = t;
    this.asks.push(ask);
  }

  /** The turn is over: nothing is running and nothing is pending. */
  #rest(t) {
    this.turnActive = false; this.lastTurnEnd = t;
    this.stack = []; this.babies = 0;
    this.asks = []; this.dizzy = false; this.question = "";
  }

  /** Remove the tool call an end event belongs to and return it: by id where the source gives one, else the most recent match. */
  #finish(e) {
    const target = e.target || "";
    let i = this.stack.length - 1;
    if (e.id !== undefined) {
      i = this.stack.findIndex(call => call.id === e.id);
      if (i < 0) return { tool: e.tool, target, key: e.key };   // never started: a permission the user refused
    } else {
      for (; i >= 0; i--) if (this.stack[i].tool === e.tool && this.stack[i].target === target) break;
      if (i < 0) i = this.stack.length - 1;
    }
    return i >= 0 ? this.stack.splice(i, 1)[0] : { tool: e.tool, target, key: e.key };
  }

  stateAt(t) {
    if (!this.hatched) return "egg";
    // Being stuck until you answer comes before how it feels, good or bad: a party would hide it for seconds, and dizzy and sick can last.
    if (this.waiting) return "waiting";
    if (t < this.partyUntil) return "party";
    if (this.sick) return "sick";
    if (this.dizzy) return "dizzy";
    if (t < this.sadUntil) return "sad";
    if (this.active) return "working";
    if (t < this.talkUntil) return "talking";
    // The turn is over and ended with a question: what he did for it is celebrated first, and what he has to say is said.
    if (this.#isAsked) return "waiting";
    // His own turn is over, and the helpers he sent out are still at it: he is not done, and not thinking either.
    if (this.swarm > 0 && !this.turnActive) return "swarming";
    // The same goes for a command: he is at it for as long as it runs.
    if (this.left) return "working";
    // It has planned to go on by itself: he lies down until then, and does not wave a flag first.
    if (this.wakes && !this.turnActive && !this.ended) return "asleep";
    // Thinking only while a turn is in progress. Once it is over there is nothing to think about: it dozes off
    // (live, after resting for a while: see restingAt).
    return this.turnActive || this.restingAt(t) ? "idle" : "asleep";
  }

  /** Live only: the turn is over and the pet is still up, before it dozes off. */
  restingAt(t) {
    return !this.turnActive && !this.ended && this.hatched && t < this.#over + this.dozeAfter;
  }

  get #isAsked() { return this.question !== "" && !this.turnActive; }

  /** When there was last anything going on: the turn ended, and the last helper came back. */
  get #over() { return Math.max(this.lastTurnEnd, this.swarmEnd); }

  /** How long (ms) the pet has been in the state it is in at time t. */
  sinceAt(t) {
    switch (this.stateAt(t)) {
      case "egg": return t;
      case "party": return t - (this.partyUntil - PARTY_MS);
      case "sick": return t - this.sickSince;
      case "dizzy": return t - this.dizzySince;
      case "sad": return t - (this.sadUntil - SAD_MS);
      case "waiting": return t - (this.waiting ? this.waitingSince : Math.max(this.lastTurnEnd, this.partyUntil, this.sadUntil, this.talkUntil));
      case "working": return t - (this.active ? this.active.t : Math.max(this.lastTurnEnd, this.partyUntil, this.sadUntil, this.talkUntil));
      case "talking": return t - this.talkSince;
      case "swarming": return t - Math.max(this.swarmSince, this.lastTurnEnd, this.partyUntil, this.sadUntil, this.talkUntil);
      case "asleep": return t - Math.max(this.#over + (this.ended || this.wakes ? 0 : this.dozeAfter), this.partyUntil, this.sadUntil, this.talkUntil);
      // Thinking began when the last thing on screen finished. Steps that show nothing (silent thinking, a helper's work) do not restart it.
      default: return t - Math.max(this.quietSince, this.partyUntil, this.sadUntil, this.talkUntil);
    }
  }

  /** Session facts that decide which version of an animation plays. See direct.js. */
  facts(t) {
    return {
      since: Math.max(0, this.sinceAt(t)), ended: this.ended, failStreak: this.failStreak, errors: this.errors,
      turnTools: this.turnTools, said: this.said, reporting: this.reporting, passed: this.passed, dizzyCount: this.dizzyCount,
      sadCause: this.sadCause, partyCause: this.partyCause, sickCause: this.sickCause, resting: this.restingAt(t), stopped: this.stopped,
      refused: t - this.refusedAt < NOD_MS, relieved: t - this.compactedAt < RELIEF_MS, crowned: this.crowned,
      asked: this.#isAsked, serving: this.serving, wakes: this.wakes, isYours: this.isYours,
    };
  }

  /** All three are 0..1. */
  stats() {
    const energy = Math.max(0, 1 - this.spent / (Math.max(this.budget || 1, MIN_BUDGET) * 1.05));
    return { fullness: this.fullness, mood: this.mood, energy };
  }
}
