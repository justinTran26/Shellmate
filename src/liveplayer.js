/**
 * Live clock: the counterpart of player.js for a session that is still running.
 * Events arrive one at a time, stamped with the time the server received them,
 * and are shown in real time. There is nothing to scrub: the past cannot be
 * replayed here and the future has not happened. No DOM.
 *
 * What differs from a replay (PLAN.md 5.5):
 *  - time is not squeezed, so the director uses real-time thresholds
 *    (LIVE_TIMING in direct.js) and the pet rests for a while after a turn
 *    before it falls asleep (LIVE_DOZE_MS);
 *  - a tool call that took a few milliseconds would flash by, so each gets a
 *    moment on screen (LIVE_TOOL_MIN), as long as that does not put the pet
 *    more than LIVE_LAG_MAX behind what is really happening;
 *  - energy cannot drain towards the session's total, which nobody knows yet:
 *    it drains towards LIVE_BUDGET_WINDOWS context windows' worth of tokens.
 */
import { dayFacts } from "./calendar.js";
import { LIVE_TIMING, direct, wearing } from "./direct.js";
import { Pet } from "./pet.js";
import { viewOf } from "./player.js";

/** A tool call is on screen at least this long, */
export const LIVE_TOOL_MIN = 700;
/** unless that would leave the pet this far behind the session. */
export const LIVE_LAG_MAX = 2000;
/** After a turn ends the pet stays up this long, then dozes off. */
export const LIVE_DOZE_MS = 45000;
/** Energy runs out after this many context windows' worth of tokens. */
export const LIVE_BUDGET_WINDOWS = 5;
/** The context window assumed until the session says how big its own is. */
export const LIVE_WINDOW = 200000;
/** How many events are kept for the log. */
export const LIVE_KEEP = 400;

/** Events nothing may hold up: the pet has to show at once that it is waiting for you. */
const URGENT = Object.freeze(["waiting"]);

export class LivePlayer {
  /** @param {{ now?: () => number }} [options] now: the clock, in ms since 1970 (replaced in tests) */
  constructor({ now = Date.now } = {}) {
    this.now = now;
    this.playing = true;   // kept so the page can treat it like a replay; a live session cannot be paused
    this.speed = 1;
    this.reset();
  }

  /** Start over with a fresh pet: a new session is being followed. */
  reset() {
    this.pet = new Pet(LIVE_WINDOW * LIVE_BUDGET_WINDOWS, { dozeAfter: LIVE_DOZE_MS });
    this.events = [];
    this.idx = 0;            // events before this index have been fed to the pet
    this.origin = null;      // the moment (ms since 1970) that is t = 0
    this.lastT = 0;
    this.toolHold = 0;       // when the tool call now on screen has had its minimum time
  }

  /** The size of the session's context window, when the server learns it: it sets the energy budget. */
  setWindow(tokens) {
    if (tokens > 0) this.pet.budget = tokens * LIVE_BUDGET_WINDOWS;
  }

  get cur() { return this.origin === null ? 0 : Math.max(0, this.now() - this.origin); }
  get duration() { return Math.max(1, this.cur); }
  get progress() { return 1; }
  get ended() { return false; }

  /**
   * Take one event from the server. `e.at` is when the server received it;
   * without one it is taken to be happening now.
   */
  push(e) {
    if (!e || typeof e.type !== "string") return;
    const now = this.now(), at = Number.isFinite(e.at) ? e.at : now;
    if (this.origin === null) this.origin = Math.min(at, now);
    const raw = Math.max(0, at - this.origin);
    let t = raw;
    if (URGENT.includes(e.type)) {
      // Whatever was being held back is shown now, so that this can be.
      for (let i = this.idx; i < this.events.length; i++) this.events[i].t = Math.min(this.events[i].t, raw);
      this.lastT = Math.min(this.lastT, raw);
      this.toolHold = 0;
    } else if (!e.agentId) {
      t = Math.min(Math.max(raw, this.toolHold), raw + LIVE_LAG_MAX);
    }
    t = Math.max(t, this.lastT);
    this.lastT = t;
    if (e.type === "tool_start" && !e.agentId) this.toolHold = t + LIVE_TOOL_MIN;
    this.events.push({ ...e, t });
    this.step();
  }

  /** Feed the pet everything that is due. Called every frame; the argument a replay takes is not needed. */
  step() {
    const cur = this.cur;
    while (this.idx < this.events.length && this.events[this.idx].t <= cur) this.pet.feed(this.events[this.idx++]);
    if (this.idx > LIVE_KEEP * 2) {
      this.events.splice(0, this.idx - LIVE_KEEP);
      this.idx = LIVE_KEEP;
    }
  }

  /** These exist so the page can drive either player; live, there is nothing for them to do. */
  toggle() {}
  seek() {}

  /** The most recent events already shown, newest first. */
  recent(count, keep = () => true) {
    const out = [];
    for (let i = this.idx - 1; i >= 0 && out.length < count; i--) if (keep(this.events[i])) out.push(this.events[i]);
    return out;
  }

  /** Everything a view needs to draw the current moment. */
  snapshot() {
    const view = viewOf(this.pet, this.cur);
    Object.assign(view.facts, dayFacts(this.now()));   // a replay shows another day, so it has no use for today's date
    view.act = direct(view, LIVE_TIMING);
    view.wear = wearing(view);
    return view;
  }
}
