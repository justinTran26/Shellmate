/** Replay clock: play, pause, speed and scrubbing over a finalized timeline. No DOM. */
import { direct, wearing } from "./direct.js";
import { Pet } from "./pet.js";
import { STUFFED_FROM } from "./rules.js";

/** Everything a view needs to draw the pet at time `cur`, apart from the director's pick (see direct.js). */
export function viewOf(pet, cur) {
  const state = pet.stateAt(cur), asking = pet.asking, isLeft = state === "working" && !pet.active, active = isLeft ? pet.left : pet.active;
  return {
    state,
    facts: pet.facts(cur),
    tool: active ? active.tool : "",
    target: active ? active.target : "",
    kind: (active && active.kind) || "",                        // what a shell command is for, where the event said (see events.js)
    ships: (active && active.ships) || "",                      // what it ships, if it works (see shipKind in rules.js)
    others: Math.max(0, pet.stack.length - 1),                  // other tool calls running at the same time
    left: isLeft ? pet.jobs.length : 0,                         // his turn is over, and so much still goes on in the background
    asking: asking ? { tool: asking.tool, target: asking.target, ships: asking.ships || "", card: asking.card || "" } : null,   // what it wants your go-ahead for
    question: asking ? "" : pet.question,                       // what it asked you at the end of its turn
    babies: pet.babies + pet.swarm,                             // helpers at work: called in this turn, or still out from an earlier one
    hatch: pet.hatched ? cur - pet.hatchedAt : Infinity,        // ms since hatching
    stats: pet.stats(),
    stuffed: pet.fullness >= STUFFED_FROM,                      // hardly any room left in the context
    counters: { tokens: pet.spent, passed: pet.passed, failed: pet.failed, dizzy: pet.dizzyCount },
  };
}

/** Time kept after the last event so the ending can play out. */
export const TAIL_MS = 5000;
export const SPEEDS = Object.freeze([1, 2, 5, 10, 25, 50]);

/**
 * A starting speed for a replay of this length (ms), so a long session does not
 * open as an hour of watching. It stops at 5x: faster than that, a tool call is
 * on screen for a tenth of a second, which is skimming, and skimming is for the
 * viewer to choose.
 */
export function speedFor(duration) {
  const minutes = duration / 60000;
  return minutes <= 6 ? 1 : minutes <= 20 ? 2 : 5;
}

export class Player {
  constructor() {
    this.pet = new Pet(1);
    this.events = [];
    this.cur = 0;        // current replay time, ms
    this.idx = 0;        // events before this index have been fed to the pet
    this.duration = 1;
    this.playing = false;
    this.speed = 1;
  }

  /** Load a finalized timeline (see finalize() in events.js) and start playing it. */
  load(events) {
    this.events = events;
    this.duration = events.length ? events[events.length - 1].t + TAIL_MS : 1;
    this.pet = new Pet(events.reduce((n, e) => n + (e.tokens || 0), 0));
    this.seek(0);
    this.playing = events.length > 0;
  }

  get ended() { return this.cur >= this.duration; }
  get progress() { return this.cur / this.duration; }

  /** Jump to any time. State is recomputed from the events, so scrubbing backwards is exact. */
  seek(t) {
    this.pet.reset();
    this.idx = 0;
    this.cur = Math.max(0, Math.min(this.duration, t));
    this.#catchUp();
  }

  /** Advance by `dt` real milliseconds. */
  step(dt) {
    if (!this.playing) return;
    this.cur = Math.min(this.duration, this.cur + dt * this.speed);
    this.#catchUp();
    if (this.ended) this.playing = false;
  }

  toggle() {
    if (this.ended) { this.seek(0); this.playing = true; }
    else this.playing = !this.playing;
  }

  #catchUp() {
    while (this.idx < this.events.length && this.events[this.idx].t <= this.cur) this.pet.feed(this.events[this.idx++]);
  }

  /** The most recent events already played, newest first. */
  recent(count, keep = () => true) {
    const out = [];
    for (let i = this.idx - 1; i >= 0 && out.length < count; i--) if (keep(this.events[i])) out.push(this.events[i]);
    return out;
  }

  /** Everything a view needs to draw the current moment. */
  snapshot() {
    const view = viewOf(this.pet, this.cur), next = this.events[this.idx];
    // Two things only a replay can know: how long until the next event, and how long the pause it is in really was.
    view.facts.left = (next ? next.t : this.duration) - this.cur;
    if (next && next.real > 0 && next.type !== "prompt") view.facts.pause = next.real;
    view.act = direct(view);
    view.wear = wearing(view);
    return view;
  }
}
