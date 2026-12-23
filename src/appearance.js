/**
 * What the pet looks like: the choices offered by the builder, and helpers to
 * validate, randomise and store them. No DOM; storage is passed in.
 *
 * To add an option, add its id here and its drawing under the same id: a guy
 * in guys.js, a colour, eyes or a hat in wardrobe.js. The builder and the
 * renderer pick it up from these tables.
 */

import { GUYS } from "./guys.js";

/** Builder sections, in display order: [key, title, [[id, label], ...]]. */
export const PARTS = Object.freeze([
  ["guy", "Mate", [["robot", "Robot"], ["dino", "Dino"], ["cat", "Loaf cat"], ["wisp", "Wisp"], ["penguin", "Penguin"], ["meerkat", "Meerkat"], ["sprout", "Sprout"], ["handheld", "Game"]]],
  ["color", "Colour", [["silver", "Silver"], ["sky", "Sky"], ["mint", "Mint"], ["moss", "Moss"], ["gold", "Gold"], ["orange", "Orange"], ["coral", "Coral"], ["violet", "Violet"]]],
  ["eyes", "Eyes", [["blocks", "Blocks"], ["big", "Big"], ["white", "White"], ["happy", "Happy"], ["closed", "Closed"], ["glasses", "Glasses"]]],
  ["hat", "Hat", [["none", "None"], ["cap", "Cap"], ["beanie", "Beanie"], ["bucket", "Bucket"], ["hardhat", "Hard hat"], ["tophat", "Top hat"], ["cowboy", "Cowboy"], ["headphones", "Headphones"]]],
]);

export const NAME_MAX = 12;

export const DEFAULT_APPEARANCE = Object.freeze({ name: "Pip", guy: "robot", color: "silver", eyes: "blocks", hat: "none" });

/** Guys there were once, and who came in their place: a mate that was saved as one looks like that now. */
const RETIRED_GUYS = Object.freeze({ gopher: "meerkat" });

const STORAGE_KEY = "shellmate.pet.v2";

/** A name as it can be kept: letters with their marks, digits, spaces and a little punctuation, and nothing that needs escaping. "" if that leaves nothing. */
export function cleanName(value) {
  const letters = String(value ?? "").replace(/[^\p{L}\p{M}\p{N} .'_-]/gu, "").replace(/\s+/g, " ").trim();
  return [...letters].slice(0, NAME_MAX).join("").trim();
}

/** The display label of a choice, e.g. partLabel("guy", "cat") -> "Loaf cat". */
export function partLabel(key, id) {
  const part = PARTS.find(p => p[0] === key);
  const choice = part && part[2].find(c => c[0] === id);
  return choice ? choice[1] : "";
}

/** Any input -> a complete, valid appearance. Unknown or missing choices fall back to the default. */
export function normalizeAppearance(input) {
  const src = input && typeof input === "object" ? { ...input } : {};
  if (Object.hasOwn(RETIRED_GUYS, src.guy)) src.guy = RETIRED_GUYS[src.guy];
  const out = { name: cleanName(src.name) || DEFAULT_APPEARANCE.name };
  for (const [key, , choices] of PARTS) {
    out[key] = choices.some(([id]) => id === src[key]) ? src[key] : DEFAULT_APPEARANCE[key];
  }
  return out;
}

/**
 * The same look on another guy. Each comes with a colour and eyes of his own;
 * what was still as the first guy came changes over, and what you chose stays.
 */
export function withGuy(look, guy) {
  const from = GUYS[look.guy], to = GUYS[guy];
  return { ...look, guy, color: look.color === from.color ? to.color : look.color, eyes: look.eyes === from.eyes ? to.eyes : look.eyes };
}

/**
 * @param {() => number} [random] returns 0..1; injectable for tests
 * @param {string} [name]
 */
export function randomAppearance(random = Math.random, name = DEFAULT_APPEARANCE.name) {
  const out = { name };
  for (const [key, , choices] of PARTS) out[key] = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))][0];
  return normalizeAppearance(out);
}

/** Returns the saved appearance, or null when there is none (first visit) or storage is unavailable. */
export function loadAppearance(storage) {
  try {
    const raw = storage && storage.getItem(STORAGE_KEY);
    return raw ? normalizeAppearance(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** Returns true when the appearance was stored. */
export function saveAppearance(storage, appearance) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeAppearance(appearance)));
    return true;
  } catch {
    return false;
  }
}
