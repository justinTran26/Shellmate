/**
 * The mates you designed, for the plugin, and which of them are out right now.
 * Every session you have running keeps a small card in the store all of them
 * share, so each can show the others' mates beside its own. Pure logic:
 * hooks/register.tsx does the reading and writing. No DOM.
 */
import { DEFAULT_APPEARANCE, normalizeAppearance } from "./appearance.js";
import { hash, recruit } from "./crew.js";
import { STATES } from "./pet.js";

/** Mates remembered. The one not brought out for longest is forgotten first. */
export const MATES_MAX = 24;
/** A session writes its card again at least this often, */
export const BEAT_MS = 15000;
/** and one that has not done so for this long is not running any more. */
export const FRESH_MS = 45000;
/** A card nobody has touched for this long is cleared away, whoever's it was. */
export const STALE_MS = 3600000;
/** Other sessions' mates shown at once; the rest are counted. */
export const OTHERS_MAX = 6;

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

/** A project as a short code made from its name: enough to know it again, without writing the name down for good. */
export const homeOf = project => hash(project).toString(36);

/** Whatever was stored -> a list of { id, home, look }, the one brought out last at the end. */
export function readMates(saved) {
  if (!Array.isArray(saved)) return [];
  return saved.filter(mate => isObject(mate) && typeof mate.id === "string" && mate.id).slice(-MATES_MAX)
    .map(({ id, home, look }) => ({ id, home: text(home, 16), look: normalizeAppearance(look) }));
}

/** Add a mate, or change one, and put him last: the latest seen. */
export const withMate = (mates, mate) => [...mates.filter(m => m.id !== mate.id), mate].slice(-MATES_MAX);

/** Who can be brought into a session: not out already, this project's own first, then the latest seen. */
export function offers(mates, home, out = []) {
  const free = mates.filter(mate => !out.includes(mate.id)).reverse();
  return [...free.filter(mate => mate.home === home), ...free.filter(mate => mate.home !== home)];
}

/** Where designing starts: the plain robot for your first, and after that somebody unlike the ones you have. */
export function draftFor(mates) {
  return mates.length ? recruit("mate " + mates.length, mates.map(mate => mate.look)) : { ...DEFAULT_APPEARANCE };
}

/**
 * What the other sessions are told about this one. What he is doing goes in as
 * a pose and two words ("Running the tests"), never which file or command.
 */
export function cardOf({ mate, look, project, since, scene }, now) {
  const { state, tool, variant, settled, hatching, babies, mood, energy, label, needsYou } = scene;
  return { mate, look, project, since, at: now, scene: { state, tool, variant, settled, hatching, babies, mood, energy, label, needsYou } };
}

/** A card as it was stored -> one that is safe to draw, or null. Another version of the plugin may have written it. */
export function readCard(id, card) {
  if (!isObject(card) || !isObject(card.scene) || !STATES.includes(card.scene.state) || !Number.isFinite(card.at)) return null;
  const { scene } = card, share = value => (Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1);
  return {
    id, mate: text(card.mate, 40), look: normalizeAppearance(card.look), project: text(card.project, 60),
    since: Number.isFinite(card.since) ? card.since : 0, at: card.at,
    scene: {
      state: scene.state, tool: text(scene.tool, 80), variant: text(scene.variant, 40), settled: scene.settled === true, hatching: scene.hatching === true,
      babies: Number.isInteger(scene.babies) ? Math.max(0, Math.min(9, scene.babies)) : 0, mood: share(scene.mood), energy: share(scene.energy),
      label: text(scene.label, 60), needsYou: scene.needsYou === true,
    },
  };
}

export const isFresh = (card, now) => now - card.at < FRESH_MS;

/**
 * Who stands beside this session's own mate. They keep their places while
 * they are out, in the order they came. When there are too many, those who
 * need you are never among the ones left out.
 * @returns {{ shown: object[], more: number }}
 */
export function crowd(cards, me, now) {
  const others = cards.filter(card => card.id !== me && isFresh(card, now)).sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
  const kept = new Set([...others.filter(card => card.scene.needsYou), ...others.filter(card => !card.scene.needsYou)].slice(0, OTHERS_MAX));
  const shown = others.filter(card => kept.has(card));
  return { shown, more: others.length - shown.length };
}
