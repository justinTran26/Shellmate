/**
 * The mates you designed, for the plugin, and which of them are out right now.
 * Every session you have running keeps a small card in the store all of them
 * share, so each can show the others' mates beside its own. Pure logic:
 * hooks/register.tsx does the reading and writing. No DOM.
 */
import { DEFAULT_APPEARANCE, normalizeAppearance, withGuy } from "./appearance.js";
import { hash, recruit } from "./crew.js";
import { DETAIL_MAX } from "./labels.js";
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
/** One that an error stopped, or that ended with a question, waits for you to go on with it, so it stays for longer: as long as the longest wait for a usage limit that is over the same day. */
export const STUCK_MS = 5 * 3600000;
/** Other chats' mates shown at once, however many chats there are, */
export const OTHERS_MAX = 4;
/** and how many more when you ask who the rest are. */
export const NAMED_MAX = 8;
/** Chats on the dashboard. More than that nobody has going at once, and each is a picture. */
export const BOARD_MAX = 40;

/**
 * How much room things take in the row above the message box, in character
 * cells: this session's mate, his words alone, another one with his words
 * beside him or, when it gets tight, under him (at least, and with room to
 * spare), and how many more there are. `off` is "Send home" beside somebody,
 * with what keeps the two apart, `done` what it takes for "Done" and "Send
 * home" to be on one line, `close` the X in the corner, which nobody else is
 * ever under, and `choice` one of your mates to pick from.
 */
export const ROOM = Object.freeze({ mine: 36, words: 20, roomy: 35.5, compact: 11.9, compactMost: 15, more: 11, off: 9.55, done: 12.5, close: 3.1, choice: 9.2 });
/** The width of a row whose width the app does not say. */
const USUAL = 100;
/** A row narrower than this has no room for yours, another one and the count of the rest. There are this many mates in it at most. */
export const NARROW = ROOM.mine + ROOM.compact + ROOM.more + ROOM.close;
const NARROW_MAX = 2;
/** Narrower than this a chat has no height to spare either: two of them at most without yours, and none while you are asked something. */
export const LOW = 60;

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

/**
 * The mates for a session, the one it should have first: this project's own, then the latest seen. Those in another chat
 * (`taken`) come after them, even if they are done there: you may not have seen that yet. Those at work there (`busy`) come last.
 */
export function offers(mates, home, { busy = [], taken = [] } = {}) {
  const rank = mate => (busy.includes(mate.id) ? 4 : taken.includes(mate.id) ? 2 : 0) + (mate.homes.includes(home) ? 0 : 1);
  return [...mates].reverse().sort((a, b) => rank(a) - rank(b));
}

/**
 * Mates that have been on screen for a while -> the same ones as they look
 * now. The very same list if none of them has changed, so that nothing is
 * drawn again for it. One who is not there any more stays as he was.
 */
export function asTheyAre(mates, saved) {
  const isSame = (a, b) => Object.keys(b).every(key => a[key] === b[key]);
  const now = mates.map(mate => { const found = saved.find(one => one.id === mate.id); return found && !isSame(mate.look, found.look) ? found : mate; });
  return now.some((mate, i) => mate !== mates[i]) ? now : mates;
}

/** The same cards, each mate as he was last saved: a look you change shows at once, and not when his own chat next says so. */
export const asSaved = (cards, saved) => cards.map(card => { const found = card.mate && saved.find(one => one.id === card.mate); return found ? { ...card, look: found.look } : card; });

/** `mates` with another look for one of them. One you have no more is not made anew. */
export const restyled = (mates, id, look) => mates.map(mate => (mate.id === id ? { ...mate, look } : mate));

/**
 * Where designing starts: the robot for your first, and after that a guy you
 * have fewest of, with a name of his own. Always as he comes, in his own colour
 * and eyes and with no hat, and so is everybody else in the list beside him.
 */
export function draftFor(mates) {
  if (!mates.length) return { ...DEFAULT_APPEARANCE };
  const { guy, name } = recruit("mate " + mates.length, mates.map(mate => mate.look));
  return { ...withGuy(DEFAULT_APPEARANCE, guy), name };
}

/**
 * What the other sessions are told about this one. What he is doing goes in as
 * a pose and two words ("Running the tests"), never which file or command.
 * `used` is when you last wrote there or brought him in, `quiet` when it was
 * last busy, or 0 while it is or while it cannot go on without you, and `waits`
 * since when it has needed you, or 0. `isOut`: you closed Shellmate there.
 */
export function cardOf({ mate, look, project, title = "", link = "", since, used = since, quiet = 0, waits = 0, isOut = false, scene }, now) {
  const { state, tool, variant, settled, hatching, babies, mood, energy, stuffed = false, wear = "", take = 0, from = 0, label, wants = "", rest = "", needsYou } = scene;
  return { mate, look, project, title, link, since, used, quiet, waits, isOut, at: now, scene: { state, tool, variant, settled, hatching, babies, mood, energy, stuffed, wear, take, from, label, wants, rest, needsYou } };
}

/** What is drawn from for a chat that has no mate: a plain egg. */
export const NOBODY = DEFAULT_APPEARANCE;

/** Whether an error ended the turn there, and nothing goes on until you write. */
export const isStuck = scene => scene.needsYou && scene.state === "sick";

/** Whether its turn ended with a question to you. It does not stand still in the middle of something, but it is not done either. */
export const isAsked = scene => scene.needsYou && scene.state === "waiting" && scene.variant === "question";

/** How long a chat may be quiet before it rests. */
export const restAfter = scene => (isStuck(scene) || isAsked(scene) ? STUCK_MS : REST_MS);

const RESTS = Object.freeze(["done", "stopped", "later"]);
/** Why nothing goes on in a chat, by its card (see PanelPet.scene). One of a version before this was said tells it by how he looks. */
function restOf({ rest, state, variant }) {
  if (rest !== undefined) return RESTS.includes(rest) ? rest : "";
  return state === "asleep" || (state === "idle" && variant === "done") ? "done" : state === "idle" && variant === "stopped" ? "stopped" : "";
}

/** Whether nothing goes on in a chat and nothing is asked of you, so that its mate may go home. One who is only waiting for your first prompt has nothing to be done with. */
export const mayGo = ({ quiet, scene }) => quiet > 0 && !scene.needsYou && scene.rest !== "";

/** Whether it has finished what you asked, all of it: not if you stopped it, nor if it is to go on by itself. */
export const isDone = card => mayGo(card) && card.scene.rest === "done";

/** Without those you have sent home from another chat's row. `sent`: when that was, by the chat's id. Whoever has been at work since is back. */
export const stillOut = (cards, sent) => cards.filter(card => !(card.quiet > 0 && card.quiet < (sent.get(card.id) ?? 0)));

/** The app's own id for a session, which is all it takes to open it there. Nothing else is ever opened. */
const isLink = value => typeof value === "string" && /^local_[A-Za-z0-9-]{1,64}$/.test(value);
export const linkTo = id => (isLink(id) ? "claude://code/continue?session=" + id : "");

/** A card as it was stored -> one that is safe to draw, or null. Another version of the plugin may have written it. */
export function readCard(id, card) {
  if (!isObject(card) || !isObject(card.scene) || !STATES.includes(card.scene.state) || !Number.isFinite(card.at)) return null;
  const { scene } = card, count = value => (Number.isSafeInteger(value) && value > 0 ? value : 0), share = value => (Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1), since = Number.isFinite(card.since) ? card.since : 0;
  return {
    id, mate: text(card.mate, 40), look: normalizeAppearance(card.look), project: text(card.project, 60), title: text(card.title, 80), link: isLink(card.link) ? card.link : "",
    since, used: Number.isFinite(card.used) ? card.used : since, quiet: Number.isFinite(card.quiet) ? card.quiet : 0, waits: Number.isFinite(card.waits) ? card.waits : 0, isOut: card.isOut === true, at: card.at,
    scene: {
      state: scene.state, tool: text(scene.tool, 80), variant: text(scene.variant, 40), settled: scene.settled === true, hatching: scene.hatching === true,
      babies: Number.isInteger(scene.babies) ? Math.max(0, Math.min(9, scene.babies)) : 0, mood: share(scene.mood), energy: share(scene.energy),
      stuffed: scene.stuffed === true, wear: text(scene.wear, 20), take: count(scene.take), from: count(scene.from),
      label: text(scene.label, 60), wants: text(scene.wants, 60), rest: restOf(scene), needsYou: scene.needsYou === true,
    },
  };
}

export const isFresh = (card, now) => now - card.at < FRESH_MS;

const isLater = (a, b) => a.used > b.used || (a.used === b.used && a.id > b.id);

/** The chat each mate was last used in. A chat without a mate is nobody's. */
export function lastUses(cards, now) {
  const uses = new Map();
  for (const card of cards) if (card.mate && isFresh(card, now) && (!uses.has(card.mate) || isLater(card, uses.get(card.mate)))) uses.set(card.mate, card);
  return uses;
}

/** One mate, one chat: whether he has left this one because you used him in another since, at work here or not. He is back when you use this one again. */
export function hasLeft(card, uses) {
  const last = uses.get(card.mate);
  return Boolean(last) && last.id !== card.id && isLater(last, card);
}

/** Who takes over in a chat that is still at work when its mate has left it: the first one who is in no chat at all, if there is one. */
export const standIn = (mates, home, uses) => offers(mates, home).find(mate => !uses.has(mate.id));

/** Every chat that is running, those that matter most now first. Of two that a mate is in, only the one he was last used in. */
function inOrder(cards, now) {
  const rank = card => (isStuck(card.scene) ? 2 : isAsked(card.scene) ? 1 : card.scene.needsYou ? 0 : card.quiet ? 4 : 3), uses = lastUses(cards, now);
  return cards.filter(card => isFresh(card, now) && !hasLeft(card, uses))
    .sort((a, b) => rank(a) - rank(b) || b.quiet - a.quiet || a.since - b.since || (a.id < b.id ? -1 : 1));
}

/**
 * The other chats that matter now, most of all first: those that cannot go on
 * until you answer, those that ended with a question, those an error has
 * stopped, then those at work, then those that finished last. A chat that has no mate yet matters as much as one with, but
 * not one you closed Shellmate in: there is nothing of it there, so there is nothing of it here. The dashboard has it. The rest
 * are only counted, so that this stays short with a thousand chats. Nobody has to tidy it.
 * @param {number} [most] how many of the rest to name as well, because you asked who they are
 * @returns {{ cards: object[], rest: object[], more: number, needing: number, busy: string[] }}
 *   `needing`: how many of the `more` need you; `busy`: the mates at work in any of them
 */
export function crowd(cards, me, now, most = 0) {
  const all = inOrder(cards, now).filter(card => card.id !== me && !card.isOut), rest = all.slice(OTHERS_MAX);
  return { cards: all.slice(0, OTHERS_MAX), rest: rest.slice(0, most), more: rest.length, needing: needy(rest), busy: [...new Set(all.filter(card => card.mate && !card.quiet).map(card => card.mate))].sort() };
}

const needy = cards => cards.filter(card => card.scene.needsYou).length;

/** What the dashboard sorts chats into, from top to bottom: those that need you, those at work, those that are done, and those that wait for your first prompt. */
export const GROUPS = Object.freeze(["needs", "working", "done", "ready"]);
const groupOf = card => (card.scene.needsYou ? "needs" : !card.quiet || card.scene.rest === "later" ? "working" : isDone(card) ? "done" : "ready");

/** Whole minutes for which it has been as it is: needed you, been at work on what you last wrote, or been done. -1 where that is not known, or says nothing. */
function minutesOf(card, now) {
  const group = groupOf(card), from = { needs: card.waits || card.quiet, working: card.used, done: card.quiet, ready: 0 }[group];
  return from > 0 ? Math.max(0, Math.floor((now - from) / 60000)) : -1;
}

/**
 * The dashboard: every chat, this one (`me`) too. Nothing on it changes but what you would see change, so that
 * it is not drawn again for nothing: when a card was written is left out, and time is in minutes.
 * @returns {{ chats: object[], more: number }} `chats`: cards with a `group`, `minutes` and `isHere`, in the order they are shown in
 */
export function boardOf(cards, me, now) {
  const all = inOrder(cards, now).map(card => ({ ...card, at: 0, group: groupOf(card), minutes: minutesOf(card, now), isHere: card.id === me }));
  const chats = GROUPS.flatMap(group => all.filter(card => card.group === group));
  const shown = chats.slice(0, BOARD_MAX), here = chats.find(card => card.isHere);
  if (here && !shown.includes(here)) shown.splice(-1, 1, here);   // however many there are, you can change the one who is here
  return { chats: shown, more: chats.length - shown.length };
}

/** What a chat goes by: its title, or its project's name until it has one. */
export const chatOf = card => card.title || card.project;

/** The names of the mates that need you, from crowd(), or of the chat where there is none: those that are shown, and as many more as are only counted. */
export const callersIn = ({ cards, needing }) => [...cards.filter(card => card.scene.needsYou).map(card => (card.mate ? card.look.name : chatOf(card))), ...new Array(needing).fill("")];

/**
 * How to fit them in one row: with their words beside them if there is room
 * for all, else under them, and if that is still too many, those who matter
 * most and a count of the rest. They stand in the order they came, so that
 * they keep their places. Whoever is left out is counted, and the last of
 * them makes way for the count: a row that hides somebody always says so,
 * however wide it is.
 * A narrow chat has little height to spare as well, so there it is two mates
 * at most and still one row: yours and, where there is room beside him, the
 * one that matters most. The count then goes into the corner over his words.
 * @param {{ cards: object[], rest?: object[], more: number, needing: number }} others from crowd()
 * @param {number} columns the width of the row, in cells; a usual one if the app does not say
 * @param {boolean} isAlone this session's own mate is not there: the row is all theirs
 * @returns {{ isInCorner: boolean, isCompact: boolean, each: number, shown: object[], hidden: object[], more: number, needing: number, words: number }}
 *   `isInCorner`: the count has no room of its own in the row; `each`: how much room one of them has; `more`: how many to say are not shown, `needing` of whom need you;
 *   `hidden`: who those are, as far as crowd() named them, those who matter most first;
 *   `words`: how wide the words of this session's own mate may be
 */
export function lineUp({ cards, rest = [], more, needing }, columns, isAlone = false) {
  const width = columns > 0 ? columns : USUAL, room = Math.max(0, width - ROOM.close - (isAlone ? 0 : ROOM.mine)), isNarrow = width < (isAlone ? LOW : NARROW), isInCorner = isNarrow && !isAlone;
  const count = isInCorner ? 0 : ROOM.more, counted = more ? count : 0, most = isNarrow ? NARROW_MAX : cards.length;
  const isCompact = cards.length * ROOM.roomy + counted > room, isAll = cards.length <= most && cards.length * ROOM.compact + counted <= room;
  const fit = Math.max(isInCorner ? 0 : 1, Math.min(most, Math.floor((room - count) / ROOM.compact)));
  const shown = !isCompact || isAll ? [...cards] : cards.slice(0, fit), hidden = cards.slice(shown.length), left = more + hidden.length;
  const said = isInCorner || shown.length * (isCompact ? ROOM.compact : ROOM.roomy) + count <= room ? left : 0;
  // What is left over goes to the others first, until their words fit under them, and then to his, up to the longest thing he says.
  // That depends on how many stand there and never on what anybody says, so nobody moves when somebody's words change.
  const free = room - (said ? count : 0), fits = Math.floor(free / Math.max(1, shown.length));
  const each = isCompact ? Math.max(ROOM.compact, Math.min(ROOM.compactMost, fits)) : ROOM.roomy;
  const words = Math.max(ROOM.words, Math.min(DETAIL_MAX, ROOM.words + free - shown.length * each));
  return {
    isInCorner, isCompact, each, shown: shown.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1)), hidden: [...hidden, ...rest], words,
    more: said, needing: said ? needing + needy(hidden) : 0,
  };
}

/**
 * How many of your `count` other mates to show when you choose who should be
 * here: as many as fill a line, with the count of the rest at the end of it.
 * A narrow window gets two lines, or it would be hardly any.
 */
export function choicesIn(count, columns) {
  const width = columns > 0 ? columns : USUAL, line = Math.max(1, Math.floor(width / ROOM.choice)), last = Math.max(1, Math.floor((width - ROOM.choice) / ROOM.choice)), lines = line < 6 ? 2 : 1;
  return count <= line * lines ? count : line * (lines - 1) + last;
}
