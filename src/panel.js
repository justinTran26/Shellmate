/**
 * The mate the plugin shows: the live engine (live.js, liveplayer.js,
 * stage.js) for the one session the plugin runs in, boiled down to a small
 * plain object that says what to draw. The object only changes when the
 * picture or the words do, so he is redrawn no more often than that.
 * No DOM, and nothing of Claude Code's: hooks/register.tsx feeds it.
 */
import { ageToday } from "./calendar.js";
import { DONE, GOODBYE, GOODBYES, HATCHING, NEWCOMER, birthdayNote, caption, lookOver, stoppedBy } from "./labels.js";
import { HookMapper } from "./live.js";
import { LivePlayer } from "./liveplayer.js";
import { bearing } from "./render.js";
import { ASK_TOOLS, STUFFED_FROM, toolFamily } from "./rules.js";
import { Stage } from "./stage.js";
import { HATCH_SHOW_MS, isSettled, playedOf, settlesIn } from "./svg.js";

/** Stats are rounded to steps: what is drawn from them does not change in between. */
const stepped = value => Math.round(value * 20) / 20;

/** States in which nothing goes on until you do something: it asks you, or an error ended the turn. */
const NEEDS_YOU = Object.freeze(["waiting", "sick"]);

/** Why a session can end while the chat goes on, with another conversation in it. */
export const GOES_ON = Object.freeze(["clear", "resume"]);
/** Whether an event is the session starting to wait for you. */
const isAsking = event => (event.type === "waiting" && !event.done) || (event.type === "tool_start" && ASK_TOOLS.includes(event.tool));

/** What he shows while he takes his leave; `why` is one of GOODBYES. It is no part of what the session is doing, so it is not his own to say. */
export const goodbye = why => ({
  state: "idle", tool: "", variant: "goodbye", settled: false, hatching: false, babies: 0, mood: 1, energy: 1, stuffed: false, wear: "", glance: false, take: 0, from: 0,
  fullness: 0, label: GOODBYE, detail: GOODBYES[why], needsYou: false,
});
/** How long that is: he waves a few times. */
export const GOODBYE_MS = 2000;

export class PanelPet {
  /** @param {{ now?: () => number }} [options] now: the clock, in ms since 1970 (replaced in tests) */
  constructor({ now = Date.now } = {}) {
    this.now = now;
    this.mapper = new HookMapper();
    this.player = new LivePlayer({ now });
    this.stage = new Stage({ hurries: false });
    this.left = Infinity;      // how long until the picture changes by itself (ms), as of the last look
    this.window = 0;
    this.room = 0;             // how much fits before Claude Code makes room by itself, where that is less than the window
    this.id = "";              // the mate's: it says when his birthday is
    this.callers = [];         // the names of the mates in other chats that need you
    this.isNewcomer = false;   // he hatched between turns, and nothing has happened since
    this.picture = { key: "", from: 0 };   // the last one, and how far into its animation he was when it came up
    this.egg = null;           // while an egg is cracking: when it hatches, what the session was at when it was laid, and what has happened since
  }

  /** A turn is going on, or helpers that an earlier one sent out are still at work. */
  get isBusy() { return this.mapper.busy || this.mapper.helpers > 0; }

  /**
   * Back to an egg. What the session is in the middle of is still known.
   * @param {number} [ms] he hatches by himself after this long, whatever goes on meanwhile, and then catches up. Only if
   *   the session needs you does he come out at once, to say so. Without it he hatches at the next thing that happens.
   */
  lay(ms = 0) {
    this.isNewcomer = false;
    this.egg = ms > 0 ? { until: this.now() + ms, ...this.#going(), isQuiet: true, held: [] } : null;
    this.player.reset();
    this.player.setWindow(this.window);
    this.stage.reset();
  }

  /** What the session is in the middle of. */
  #going() { return { busy: this.mapper.busy, helpers: this.mapper.helpers, question: this.mapper.question, begun: this.mapper.begun }; }

  /** Hatch now, because you just asked for him. If a turn is going on he joins in with what it is at; if not, it is your turn, or that of the helpers still out, or a question is open. */
  hatch() {
    if (this.player.pet.hatched) return;
    const { busy, helpers, question, begun, isQuiet, held } = this.egg ?? { ...this.#going(), isQuiet: true, held: [] };
    this.egg = null;
    this.player.push({ type: "prompt" });
    if (!busy) this.player.push({ type: "turn_end", helpers, question });
    this.isNewcomer = !busy && !helpers && !question && isQuiet;
    for (const event of [...begun, ...held]) this.player.push(event);
  }

  /** Pass events on to him, or keep them for when he is out of his egg. */
  #push(events) {
    if (!this.egg) { for (const event of events) this.player.push(event); return; }
    this.egg.held.push(...events);
    if (events.some(isAsking)) this.hatch();
  }

  /** One thing that happened, in the shape of a hook payload (see live.js). */
  hear(payload) {
    const { events } = this.mapper.map(payload, this.now());
    if (payload.hook_event_name === "SessionEnd" && GOES_ON.includes(payload.reason)) { this.lay(); return; }   // another conversation, a new egg
    if (events.length) { this.isNewcomer = false; if (this.egg) this.egg.isQuiet = false; }
    this.#push(events);
  }

  /** A call has been allowed, by you or by the rules, and runs now: he stops waiting for you and gets to work. */
  allowed(toolUseId) {
    this.#push(this.mapper.allowed(toolUseId));
  }

  /** @param {{ context?: number, window?: number, room?: number, spent?: number }} usage tokens in context, the size of the window, how much of it is used before room is made, and tokens newly spent */
  measure({ context, window, room, spent = 0 }) {
    if (room > 0) this.room = room;
    if (window > 0) {
      if (window !== this.window && !(room > 0)) this.room = 0;   // another model: what was known goes for the last one
      this.window = window;
      this.player.setWindow(window);
    }
    if (!this.player.pet.hatched && !this.egg) return;
    this.#push([{ type: "assistant_text", out: 0, ...(spent > 0 && { tokens: spent }), ...(context >= 0 && this.window > 0 && { contextUsed: Math.min(1, context / this.window) }) }]);
  }

  /**
   * What to draw at this moment, as plain data.
   * @returns {{ state: string, tool: string, variant: string, settled: boolean, hatching: boolean, babies: number, mood: number, energy: number,
   *   stuffed: boolean, wear: string, glance: boolean, take: number, from: number, fullness: number, label: string, detail: string, needsYou: boolean }}
   *   `take` and `from`: which showing of the picture this is, and how far into it he was when it came up (see playing in svg.js)
   */
  scene() {
    this.#push(this.mapper.tidy(this.now()));
    if (this.egg && this.now() >= this.egg.until) this.hatch();
    this.player.step();
    const snapshot = this.player.snapshot();
    snapshot.stuffed = snapshot.stats.fullness * this.window >= STUFFED_FROM * Math.min(this.window, this.room || this.window) && this.window > 0;
    const view = this.stage.show(snapshot, this.now()), { label, detail } = view.state === "sick" ? stoppedBy(view.facts.sickCause) : caption(view);
    this.left = Math.min(...[this.stage.left, settlesIn(view, view.act.since), HATCH_SHOW_MS - view.hatch].filter(ms => ms > 0));
    const scene = {
      state: view.state, tool: view.tool, variant: view.act.variant,
      settled: isSettled(view, view.act.since), hatching: view.state !== "egg" && view.hatch < HATCH_SHOW_MS,
      babies: view.babies, mood: stepped(view.stats.mood), energy: stepped(view.stats.energy), fullness: stepped(view.stats.fullness),
      stuffed: view.stuffed, wear: view.wear, glance: false, take: this.stage.take, from: 0, label, detail, needsYou: NEEDS_YOU.includes(snapshot.state),
    };
    if (this.egg) return this.#joined({ ...scene, wear: "", ...HATCHING }, view);
    return this.#joined(this.#lookingOver(this.isNewcomer ? this.#ready(scene) : view.state === "asleep" ? { ...scene, label: DONE } : scene), view);
  }

  /** The picture can change in the middle of an animation: a helper comes in, he puts something on. It then goes on from where he was, and does not start over. */
  #joined(scene, view) {
    const { state, tool, variant, settled, hatching, babies, stuffed, wear, glance, take } = scene, { glum, pace } = bearing(scene);
    const key = [state, toolFamily(tool), variant, settled, hatching, babies, stuffed, wear, glance, take, glum, pace].join("|");
    if (key !== this.picture.key) this.picture = { key, from: Math.max(0, Math.round(playedOf(view, view.act.since))) };
    return { ...scene, from: this.picture.from };
  }

  /** No turn has ended for him: he stands there and is ready, on his birthday with a cake, and later on he nods off. */
  #ready(scene) {
    if (scene.state !== "idle") return { ...scene, detail: NEWCOMER.detail };
    const age = ageToday(this.id, this.now());
    return age ? { ...scene, variant: "birthday", settled: false, label: NEWCOMER.label, detail: birthdayNote(age) } : { ...scene, variant: "still", settled: true, ...NEWCOMER };
  }

  /** With nothing to do himself, he looks over to a mate in another chat who needs you. It wakes him. */
  #lookingOver(scene) {
    const isFree = scene.state === "asleep" || (scene.state === "idle" && ["still", "birthday", "done", "stopped"].includes(scene.variant));
    if (!isFree || !this.callers.length) return scene;
    const isUp = scene.state === "asleep" ? { state: "idle", variant: this.isNewcomer ? "still" : "done", settled: true, wear: scene.wear === "nightcap" ? "" : scene.wear } : {};
    return { ...scene, ...isUp, glance: true, detail: lookOver(this.callers) };
  }
}
