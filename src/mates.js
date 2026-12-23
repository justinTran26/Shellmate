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
/** Projects a mate comes back to by himself. The one he was in longest ago is forgotten first. */
export const HOMES_MAX = 40;

/** A chat nothing has happened in for this long is resting: its mate goes, there and beside the others, until the chat is used again. */
export const REST_MS = 15 * 60000;
/** Other chats' mates shown at once, however many chats there are. */
export const OTHERS_MAX = 4;

/**
 * How much room things take in the row above the message box, in character
 * cells: this session's mate, and another one with his words beside him or,
 * when it gets tight, under him.
 */
export const ROOM = Object.freeze({ mine: 38, roomy: 31, compact: 17 });

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

/** A project as a short code made from its name: enough to know it again, without writing the name down for good. */
export const homeOf = project => hash(project).toString(36);

/** Whatever was stored -> a list of { id, homes, look }, the one brought out last at the end. */
export function readMates(saved) {
  if (!Array.isArray(saved)) return [];
  return saved.filter(mate => isObject(mate) && typeof mate.id === "string" && mate.id).slice(-MATES_MAX)
    // Version 0.2 knew one home, not a list.
    .map(({ id, homes, home, look }) => ({ id, homes: (Array.isArray(homes) ? homes : [home]).map(h => text(h, 16)).filter(Boolean).slice(-HOMES_MAX), look: normalizeAppearance(look) }));
}

const without = (mate, home) => ({ ...mate, homes: mate.homes.filter(h => h !== home) });

/**
 * A mate moves in: new, changed or as he was. He is put last, the latest seen,
 * and from now on he comes to this project by himself, in place of `leaving`.
 */
export function moveIn(mates, { id, look }, home, leaving = "") {
  const homes = mates.find(mate => mate.id === id)?.homes ?? [];
  const others = mates.filter(mate => mate.id !== id).map(mate => (mate.id === leaving ? without(mate, home) : mate));
  return [...others, { id, look, homes: [...homes.filter(h => h !== home), home].slice(-HOMES_MAX) }].slice(-MATES_MAX);
}

/** The mates for a session, the one it should have first: this project's own, then the latest seen. */
export function offers(mates, home) {
  const all = [...mates].reverse();
  return [...all.filter(mate => mate.homes.includes(home)), ...all.filter(mate => !mate.homes.includes(home))];
}

/** Where designing starts: the plain robot for your first, and after that somebody unlike the ones you have. */
export function draftFor(mates) {
  return mates.length ? recruit("mate " + mates.length, mates.map(mate => mate.look)) : { ...DEFAULT_APPEARANCE };
}

/**
 * What the other sessions are told about this one. What he is doing goes in as
 * a pose and two words ("Running the tests"), never which file or command.
 * `quiet` is when it was last busy, or 0 while it is or while it needs you.
 */
export function cardOf({ mate, look, project, title = "", link = "", since, quiet = 0, scene }, now) {
  const { state, tool, variant, settled, hatching, babies, mood, energy, label, needsYou } = scene;
  return { mate, look, project, title, link, since, quiet, at: now, scene: { state, tool, variant, settled, hatching, babies, mood, energy, label, needsYou } };
}

/** The app's own id for a session, which is all it takes to open it there. Nothing else is ever opened. */
const isLink = value => typeof value === "string" && /^local_[A-Za-z0-9-]{1,64}$/.test(value);
export const linkTo = id => (isLink(id) ? "claude://code/continue?session=" + id : "");

/** A card as it was stored -> one that is safe to draw, or null. Another version of the plugin may have written it. */
export function readCard(id, card) {
  if (!isObject(card) || !isObject(card.scene) || !STATES.includes(card.scene.state) || !Number.isFinite(card.at)) return null;
  const { scene } = card, share = value => (Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1);
  return {
    id, mate: text(card.mate, 40), look: normalizeAppearance(card.look), project: text(card.project, 60), title: text(card.title, 80), link: isLink(card.link) ? card.link : "",
    since: Number.isFinite(card.since) ? card.since : 0, quiet: Number.isFinite(card.quiet) ? card.quiet : 0, at: card.at,
    scene: {
      state: scene.state, tool: text(scene.tool, 80), variant: text(scene.variant, 40), settled: scene.settled === true, hatching: scene.hatching === true,
      babies: Number.isInteger(scene.babies) ? Math.max(0, Math.min(9, scene.babies)) : 0, mood: share(scene.mood), energy: share(scene.energy),
      label: text(scene.label, 60), needsYou: scene.needsYou === true,
    },
  };
}

export const isFresh = (card, now) => now - card.at < FRESH_MS;

/**
 * The other chats that matter now, most of all first: those that need you,
 * then those at work, then those that finished last. The rest are left out,
 * so that this stays short with a thousand chats. Nobody has to tidy it.
 */
export function crowd(cards, me, now) {
  const rank = card => (card.scene.needsYou ? 0 : card.quiet ? 2 : 1);
  return cards.filter(card => card.id !== me && isFresh(card, now))
    .sort((a, b) => rank(a) - rank(b) || b.quiet - a.quiet || a.since - b.since || (a.id < b.id ? -1 : 1))
    .slice(0, OTHERS_MAX);
}

/**
 * How to fit them in one row: with their words beside them if there is room
 * for all, else under them, and if that is still too many, those who matter
 * most. They stand in the order they came, so that they keep their places.
 * @param {object[]} others from crowd()
 * @param {number} columns the width of the row, in cells; a usual one if the app does not say
 * @param {boolean} isAlone this session's own mate is not there: the row is all theirs
 * @returns {{ isCompact: boolean, shown: object[] }}
 */
export function lineUp(others, columns, isAlone = false) {
  const room = (columns > 0 ? columns : 100) - (isAlone ? 0 : ROOM.mine), isCompact = others.length * ROOM.roomy > room;
  const shown = isCompact ? others.slice(0, Math.max(1, Math.floor(room / ROOM.compact))) : [...others];
  return { isCompact, shown: shown.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1)) };
}
