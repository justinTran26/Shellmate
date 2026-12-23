/**
 * Which pet goes with which live session. A project keeps its pet, so that you
 * come to know who works where; a second session in the same project gets
 * another. The first project ever seen gets the pet you built yourself, and
 * the others are made up here, as different from those on screen as can be.
 * No DOM; storage is passed in.
 */
import { PARTS, normalizeAppearance } from "./appearance.js";
import { GUYS } from "./guys.js";

/** Stands for the pet you built, which is saved by itself (see appearance.js). */
export const MINE = "mine";
/** Projects remembered. The one not seen for longest is forgotten first. */
export const CREW_MAX = 60;
export const NAMES = Object.freeze(["Bit", "Dot", "Mo", "Zed", "Tab", "Nib", "Pixel", "Juno", "Taco", "Fig", "Olive", "Otto", "Rex", "Kit", "Bean", "Echo", "Wren", "Ziggy", "Pogo", "Miso"]);

const STORAGE_KEY = "shellmate.crew.v1";

/** A short number for a text (FNV-1a). Not a secret, only a way to always come out the same. */
export function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Numbers from 0 to 1 that look random but follow from the seed (mulberry32). */
function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Make up a pet: the same one for the same seed and company, and one that stands out from `others`. */
export function recruit(seed, others = []) {
  const roll = dice(hash(seed));
  const rarest = (choices, key) => {
    const count = choices.map(id => others.filter(look => look[key] === id).length), least = Math.min(...count);
    const free = choices.filter((id, i) => count[i] === least);
    return free[Math.floor(roll() * free.length)];
  };
  const ids = key => PARTS.find(part => part[0] === key)[2].map(([id]) => id);
  const guy = rarest(ids("guy"), "guy");
  return normalizeAppearance({ guy, color: rarest(ids("color"), "color"), eyes: GUYS[guy].eyes, hat: rarest(ids("hat"), "hat"), name: rarest(NAMES, "name") });
}

/** The saved crew: a Map of place (see Crew) to MINE or an appearance. */
function load(storage) {
  try {
    const list = JSON.parse(storage.getItem(STORAGE_KEY));
    if (!Array.isArray(list)) return new Map();
    return new Map(list.filter(entry => Array.isArray(entry) && typeof entry[0] === "string").slice(-CREW_MAX)
      .map(([place, who]) => [place, who === MINE ? MINE : normalizeAppearance(who)]));
  } catch {
    return new Map();
  }
}

export class Crew {
  constructor(storage) {
    this.storage = storage;
    this.members = load(storage);
  }

  #save() {
    try { this.storage.setItem(STORAGE_KEY, JSON.stringify([...this.members])); } catch { /* they are made up again next time */ }
  }

  /**
   * Find the pet for a session that has just appeared.
   * @param {string} project what the project is called
   * @param {{ place: string, look: object }[]} present who is on screen already
   * @param {object} mine the look of the pet you built
   * @returns {{ place: string, look: object }} place: whose desk it is, so to speak: the project, and which of its sessions.
   *   Kept as a number made from the name, so the names of your folders are not written down in the browser
   */
  join(project, present, mine) {
    let nth = 1, place;
    do place = hash(project + "\n" + nth++).toString(36); while (present.some(p => p.place === place));
    const who = this.members.get(place) ?? (this.members.size ? recruit(place, [mine, ...present.map(p => p.look)]) : MINE);
    this.members.delete(place);   // put back at the end: the latest seen
    this.members.set(place, who);
    if (this.members.size > CREW_MAX) this.members.delete([...this.members.keys()].find(key => this.members.get(key) !== MINE));
    this.#save();
    return { place, look: who === MINE ? mine : who };
  }

  isMine(place) { return this.members.get(place) === MINE; }

  /** Give a made-up pet another look. */
  dress(place, look) {
    this.members.set(place, normalizeAppearance(look));
    this.#save();
  }
}
