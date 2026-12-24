/**
 * The stage: sees to it that every animation the pet starts, it finishes.
 *
 * The session decides what the pet should be doing (pet.js, direct.js), and
 * that can change at any moment. The stage stands between that and the
 * drawing: when the session moves on in the middle of an animation, the rest
 * of it is played first, faster if there is much left, and only then does the
 * next one begin, from its own beginning. If something came and went in the
 * meantime, the latest such thing is acted out before the pet goes back to
 * thinking or sleep; anything else is left to the log. So the pet is never
 * more than two times HURRY_MS behind.
 *
 * The plugin's pictures play by themselves and cannot be sped up. There an
 * animation with more than HURRY_MS left is not finished: it has its HURRY_MS
 * on screen, and then melts into the next one (see film.js).
 *
 * It keeps its own time, which is why the pet carries on moving while a replay
 * is paused or over. Pure logic, no drawing.
 */
import { TOOL_VARIANTS } from "./direct.js";
import { toolFamily } from "./rules.js";

/** The rest of an animation takes at most this long once something else is waiting to be shown (ms). */
export const HURRY_MS = 1500;

/** What the pet does when there is nothing to show; and a wait, which means nothing once it is over. Not worth catching up on. */
const FILLER = Object.freeze(["idle", "asleep"]), PASSING = Object.freeze([...FILLER, "egg", "waiting", "swarming"]);

/** A question at the end of a turn is there to stay, as rest is: what he missed before it can be shown first. */
const isFiller = ({ state, act }) => FILLER.includes(state) || (state === "waiting" && act.variant === "question");

/** Goes round for ever; `ms` is once round. */
const loop = ms => Object.freeze({ ms, once: false });
/** Has an ending: after `ms` it is done, and holds or only fidgets. */
const once = ms => Object.freeze({ ms, once: true });

/** Something on its way out of the door looks the same whether a command or a connector does it. */
const SHIPPING = { commit: loop(1600), push: loop(1600), pr: loop(2800), merge: loop(2000) };

/**
 * How long each animation takes, by state (or tool family) and version. These
 * are the lengths of the scenes in scenes.js: change one there, change it here.
 * A picture is up for 80 ms, so each is a whole number of those.
 */
export const LENGTHS = Object.freeze({
  egg: { egg: once(0) },   // hatching is what ends it
  idle: { calm: loop(1440), pondering: loop(1440), puzzling: loop(4000), restless: loop(3200), patient: loop(6000),
    nod: once(1200), relieved: loop(1600),
    done: once(800), stopped: once(800), birthday: loop(2000), goodbye: loop(640), still: once(0) },
  talking: { aside: once(1280), explain: loop(3200), report: once(1600) },
  swarming: { buzz: loop(1200), hive: loop(1200) },
  waiting: { notice: once(560), wave: loop(2400), impatient: loop(640), question: once(560) },
  sad: { wince: once(560), crushed: once(800), raincloud: loop(2000) },
  dizzy: { woozy: loop(1920), spinning: loop(960) },
  sick: { thermometer: once(1440), fever: loop(1600) },
  party: { cheer: loop(2400), encore: loop(2400), committed: loop(2400), opened: loop(2400), shipped: loop(2400), victory: loop(2400) },
  asleep: { nap: loop(4000), deep: loop(4000), night: loop(4000) },
  Read: { code: loop(4000), docs: loop(4000), data: loop(4000) },
  Edit: { diff: loop(6720) }, Write: { pencil: loop(4800) },
  Bash: { run: loop(3840), test: loop(3840), git: loop(3200), install: loop(6400), friday: loop(3200), ...SHIPPING },
  Grep: { magnifier: loop(4000) }, Glob: { folders: loop(4800) },
  WebSearch: { globe: loop(3200) }, WebFetch: { download: loop(3200) },
  Agent: { helper: once(2560) }, Todo: { checklist: loop(4000) }, Mcp: { plug: once(1680), ...SHIPPING },
  Other: { busy: loop(1600) },
});

/** Which animation a view asks for: a group and version in LENGTHS. */
function sceneOf(view) {
  const family = toolFamily(view.tool);
  const group = view.state !== "working" ? view.state : Object.hasOwn(TOOL_VARIANTS, family) ? family : "Other";
  return { group, variant: view.act.variant };
}

/** The length of the animation a view asks for. One that is not listed is taken to have nothing to finish. */
export function lengthOf(view) {
  const { group, variant } = sceneOf(view);
  return (Object.hasOwn(LENGTHS, group) && LENGTHS[group][variant]) || once(0);
}

/** How far into a previewed animation to be after `ms`: it starts over now and then, but only between rounds. */
export function previewTime(view, ms, every) {
  const length = lengthOf(view).ms;
  return ms % (length ? Math.ceil(every / length) * length : every);
}

export class Stage {
  /** @param {{ hurries?: boolean }} [options] hurries: whether the rest of an animation can be played faster */
  constructor({ hurries = true } = {}) {
    this.hurries = hurries;
    this.take = 0;         // how many animations it has begun
    this.reset();
  }

  /** Forget what is on: the next view is shown as it is. For a jump in time, where there is nothing to finish. */
  reset() {
    this.view = null;      // the view being acted out
    this.scene = "";
    this.played = 0;       // ms of its animation shown so far
    this.end = -1;         // where it has to get to before something else may start; -1 when nothing else is waiting
    this.rate = 1;
    this.asked = 0;        // the view's own time in the state, to notice it starting over
    this.again = false;    // an animation with an ending has been asked for once more
    this.last = 0;
    this.missed = null;    // the latest view worth showing that came up while another was being finished
  }

  /** How long until something else starts (ms), if the session does not change its mind: Infinity when nothing is waiting. */
  get left() { return this.end < 0 ? Infinity : Math.max(0, this.end - this.played) / this.rate; }

  /** Where the animation that is on has to get to before it may make way: the end of this round, one that has only just begun included. */
  #endOf({ ms, once: ends }) {
    if (!ms) return this.played;
    const end = ends ? Math.max(ms, this.played) : Math.ceil(Math.max(1, this.played) / ms) * ms;
    return this.hurries || end - this.played <= HURRY_MS ? end : Math.max(HURRY_MS, this.played);
  }

  #begin(view, scene, played) {
    this.view = view; this.scene = scene; this.played = played; this.take += 1;
    this.end = -1; this.rate = 1; this.again = false; this.missed = null;
  }

  /**
   * @param {object} view a player snapshot: what the session says the pet should be doing
   * @param {number} now a clock in ms that runs whenever the pet should move
   * @returns {object} the view to draw. The pose and its caption may be those of a moment ago; stats and counters are current
   */
  show(view, now) {
    const { group, variant } = sceneOf(view), scene = group + ":" + variant, since = view.act.since;
    const passed = this.view ? Math.max(0, now - this.last) : 0;
    this.last = now;
    if (!this.view) this.#begin(view, scene, since);
    else {
      const length = lengthOf(this.view), { ms, once: ends } = length;
      if (scene === this.scene && !(this.missed && isFiller(view))) {
        // The same animation, perhaps for another file: it carries on, without a jump back to the start.
        // Not if he is back at thinking or rest, and a quick step that came in between has yet to be seen: that goes first.
        this.end = -1; this.rate = 1; this.view = view; this.missed = null;
        this.played += passed;
        if (since < this.asked) this.again = ends;
        if (this.again && this.played >= ms) this.#begin(view, scene, 0);
      } else {
        if (this.end < 0) {
          this.end = this.#endOf(length);
          this.rate = Math.max(1, (this.end - this.played) / HURRY_MS);
        }
        if (!PASSING.includes(view.state)) this.missed = { view, scene };
        this.played += passed * this.rate;
        if (this.played >= this.end) {
          const next = isFiller(view) && this.missed ? this.missed : { view, scene };
          this.#begin(next.view, next.scene, 0);
        }
      }
    }
    this.asked = since;
    return { ...this.view, stats: view.stats, stuffed: view.stuffed, counters: view.counters, hatch: view.hatch, act: { variant: this.view.act.variant, since: this.played } };
  }
}
