/**
 * The mate the plugin shows: the live engine (live.js, liveplayer.js,
 * stage.js) for the one session the plugin runs in, boiled down to a small
 * plain object that says what to draw. The object only changes when the
 * picture or the words do, so he is redrawn no more often than that.
 * No DOM, and nothing of Claude Code's: hooks/register.tsx feeds it.
 */
import { DONE, NEWCOMER, caption } from "./labels.js";
import { HookMapper } from "./live.js";
import { LivePlayer } from "./liveplayer.js";
import { Stage } from "./stage.js";
import { HATCH_SHOW_MS, isSettled } from "./svg.js";

/** Stats are rounded to steps: what is drawn from them does not change in between. */
const stepped = value => Math.round(value * 20) / 20;

export class PanelPet {
  /** @param {{ now?: () => number }} [options] now: the clock, in ms since 1970 (replaced in tests) */
  constructor({ now = Date.now } = {}) {
    this.now = now;
    this.mapper = new HookMapper();
    this.player = new LivePlayer({ now });
    this.stage = new Stage();
    this.window = 0;
    this.isNewcomer = false;   // he hatched between turns, and nothing has happened since
  }

  /** A turn is going on, or helpers that an earlier one sent out are still at work. */
  get isBusy() { return this.mapper.busy || this.mapper.helpers > 0; }

  /** Back to an egg. What the session is in the middle of is still known. */
  lay() {
    this.isNewcomer = false;
    this.player.reset();
    this.player.setWindow(this.window);
    this.stage.reset();
  }

  /** Hatch now, because you just asked for him. If a turn is going on he joins in; if not, it is your turn. */
  hatch() {
    if (this.player.pet.hatched) return;
    this.player.push({ type: "prompt" });
    this.isNewcomer = !this.isBusy;
    if (this.isNewcomer) this.player.push({ type: "turn_end" });
  }

  /** One thing that happened, in the shape of a hook payload (see live.js). */
  hear(payload) {
    const { events } = this.mapper.map(payload, this.now());
    if (payload.hook_event_name === "SessionEnd" && payload.reason === "clear") { this.lay(); return; }   // a new conversation, a new egg
    if (events.length) this.isNewcomer = false;
    for (const event of events) this.player.push(event);
  }

  /** A call has been allowed, by you or by the rules, and runs now: he stops waiting for you and gets to work. */
  allowed(toolUseId) {
    for (const event of this.mapper.allowed(toolUseId)) this.player.push(event);
  }

  /** @param {{ context?: number, window?: number, spent?: number }} usage tokens in context, the size of the window, and tokens newly spent */
  measure({ context, window, spent = 0 }) {
    if (window > 0) { this.window = window; this.player.setWindow(window); }
    if (!this.player.pet.hatched) return;
    this.player.push({ type: "assistant_text", out: 0, ...(spent > 0 && { tokens: spent }), ...(context >= 0 && this.window > 0 && { contextUsed: Math.min(1, context / this.window) }) });
  }

  /**
   * What to draw at this moment, as plain data.
   * @returns {{ state: string, tool: string, variant: string, settled: boolean, hatching: boolean, babies: number,
   *   mood: number, energy: number, fullness: number, label: string, detail: string, needsYou: boolean }}
   */
  scene() {
    for (const event of this.mapper.tidy(this.now())) this.player.push(event);
    this.player.step();
    const snapshot = this.player.snapshot(), view = this.stage.show(snapshot, this.now()), { label, detail } = caption(view);
    const scene = {
      state: view.state, tool: view.tool, variant: view.act.variant,
      settled: isSettled(view, view.act.since), hatching: view.state !== "egg" && view.hatch < HATCH_SHOW_MS,
      babies: view.babies, mood: stepped(view.stats.mood), energy: stepped(view.stats.energy), fullness: stepped(view.stats.fullness),
      label, detail, needsYou: snapshot.state === "waiting",
    };
    if (!this.isNewcomer) return view.state === "asleep" ? { ...scene, label: DONE } : scene;
    // No turn has ended for him: he stands there and is ready, and later on he nods off.
    return view.state === "idle" ? { ...scene, variant: "still", settled: true, ...NEWCOMER } : { ...scene, detail: NEWCOMER.detail };
  }
}
