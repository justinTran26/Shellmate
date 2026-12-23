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
import { ASK_TOOLS, STUFFED_FROM } from "./rules.js";
import { Stage } from "./stage.js";
import { HATCH_SHOW_MS, isSettled } from "./svg.js";

/** Stats are rounded to steps: what is drawn from them does not change in between. */
const stepped = value => Math.round(value * 20) / 20;

/** States in which nothing goes on until you do something: it asks you, or an error ended the turn. */
const NEEDS_YOU = Object.freeze(["waiting", "sick"]);

/** Whether an event is the session starting to wait for you. */
const isAsking = event => (event.type === "waiting" && !event.done) || (event.type === "tool_start" && ASK_TOOLS.includes(event.tool));

/** What he shows while he takes his leave; `why` is one of GOODBYES. It is no part of what the session is doing, so it is not his own to say. */
export const goodbye = why => ({
  state: "idle", tool: "", variant: "goodbye", settled: false, hatching: false, babies: 0, mood: 1, energy: 1, stuffed: false, wear: "", glance: false,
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
    this.stage = new Stage();
    this.window = 0;
    this.room = 0;             // how much fits before Claude Code makes room by itself, where that is less than the window
    this.id = "";              // the mate's: it says when his birthday is
    this.callers = [];         // the names of the mates in other chats that need you
    this.isNewcomer = false;   // he hatched between turns, and nothing has happened since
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
    this.egg = ms > 0 ? { until: this.now() + ms, busy: this.mapper.busy, helpers: this.mapper.helpers, isQuiet: true, held: [] } : null;
    this.player.reset();
    this.player.setWindow(this.window);
    this.stage.reset();
  }

  /** Hatch now, because you just asked for him. If a turn is going on he joins in; if not, it is your turn, or that of the helpers still out. */
  hatch() {
    if (this.player.pet.hatched) return;
    const { busy, helpers, isQuiet, held } = this.egg ?? { busy: this.mapper.busy, helpers: this.mapper.helpers, isQuiet: true, held: [] };
    this.egg = null;
    this.player.push({ type: "prompt" });
    if (!busy) this.player.push({ type: "turn_end", helpers });
    this.isNewcomer = !busy && !helpers && isQuiet;
    for (const event of held) this.player.push(event);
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
    if (payload.hook_event_name === "SessionEnd" && payload.reason === "clear") { this.lay(); return; }   // a new conversation, a new egg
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
   *   stuffed: boolean, wear: string, glance: boolean, fullness: number, label: string, detail: string, needsYou: boolean }}
   */
  scene() {
    this.#push(this.mapper.tidy(this.now()));
    if (this.egg && this.now() >= this.egg.until) this.hatch();
    this.player.step();
    const snapshot = this.player.snapshot();
    snapshot.stuffed = snapshot.stats.fullness * this.window >= STUFFED_FROM * Math.min(this.window, this.room || this.window) && this.window > 0;
    const view = this.stage.show(snapshot, this.now()), { label, detail } = view.state === "sick" ? stoppedBy(view.facts.sickCause) : caption(view);
    const scene = {
      state: view.state, tool: view.tool, variant: view.act.variant,
      settled: isSettled(view, view.act.since), hatching: view.state !== "egg" && view.hatch < HATCH_SHOW_MS,
      babies: view.babies, mood: stepped(view.stats.mood), energy: stepped(view.stats.energy), fullness: stepped(view.stats.fullness),
      stuffed: view.stuffed, wear: view.wear, glance: false, label, detail, needsYou: NEEDS_YOU.includes(snapshot.state),
    };
    if (this.egg) return { ...scene, wear: "", ...HATCHING };
    return this.#lookingOver(this.isNewcomer ? this.#ready(scene) : view.state === "asleep" ? { ...scene, label: DONE } : scene);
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
