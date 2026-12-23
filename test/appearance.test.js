import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE, NAME_MAX, PARTS, cleanName, loadAppearance, normalizeAppearance, partLabel, randomAppearance, saveAppearance, withGuy } from "../src/appearance.js";
import { GUYS } from "../src/guys.js";
import { COLORS, EYES, HATS } from "../src/wardrobe.js";

const ids = key => PARTS.find(p => p[0] === key)[2].map(c => c[0]);

function fakeStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, data };
}

test("the default is valid", () => {
  assert.deepEqual(normalizeAppearance(DEFAULT_APPEARANCE), { ...DEFAULT_APPEARANCE });
});

test("every option is drawn, and everything drawn is offered", () => {
  assert.deepEqual(ids("guy").sort(), Object.keys(GUYS).sort());
  assert.deepEqual(ids("color").sort(), Object.keys(COLORS).sort());
  assert.deepEqual(ids("eyes").sort(), [...EYES].sort());
  assert.deepEqual(ids("hat").sort(), Object.keys(HATS).sort());
  for (const [key, title, choices] of PARTS) {
    assert.ok(title, key);
    assert.equal(new Set(choices.map(c => c[0])).size, choices.length, key + " ids are unique");
    assert.ok(key in DEFAULT_APPEARANCE, key + " has a default");
  }
});

test("a mate's name fits on his card: a long one would make it wider than the others", () => {
  for (const [id, label] of PARTS.find(part => part[0] === "guy")[2]) assert.ok(label.length <= 8, `${id}: "${label}"`);
});

test("another guy brings his own colour and eyes, but keeps what you chose", () => {
  for (const [id, guy] of Object.entries(GUYS)) assert.ok(ids("color").includes(guy.color) && ids("eyes").includes(guy.eyes), id);
  assert.deepEqual(withGuy(DEFAULT_APPEARANCE, "cat"), { name: "Pip", guy: "cat", color: "orange", eyes: "closed", hat: "none" });
  const chosen = { ...DEFAULT_APPEARANCE, color: "violet", eyes: "glasses", hat: "cap" };
  assert.deepEqual(withGuy(chosen, "dino"), { ...chosen, guy: "dino" });
  for (const id of Object.keys(GUYS)) assert.deepEqual(withGuy(withGuy(DEFAULT_APPEARANCE, id), "robot"), { ...DEFAULT_APPEARANCE }, "there and back: " + id);
});

test("partLabel names a choice", () => {
  assert.equal(partLabel("color", "coral"), "Coral");
  assert.equal(partLabel("guy", "cat"), "Loaf cat");
  assert.equal(partLabel("guy", "nope"), "");
  assert.equal(partLabel("nope", "x"), "");
});

test("normalize repairs anything", () => {
  for (const junk of [null, undefined, 42, "x", [], { color: "plaid", guy: 7, hat: null, name: {} }]) {
    assert.deepEqual(normalizeAppearance(junk), { ...DEFAULT_APPEARANCE, name: normalizeAppearance(junk).name });
  }
  assert.equal(normalizeAppearance({ color: "sky" }).color, "sky");
  assert.equal(normalizeAppearance({ color: "sky", bogus: 1 }).bogus, undefined);
  assert.equal(normalizeAppearance({ hat: "__proto__" }).hat, DEFAULT_APPEARANCE.hat);
});

test("names are trimmed, cleaned and capped", () => {
  assert.equal(normalizeAppearance({ name: "  Byte  " }).name, "Byte");
  assert.equal(normalizeAppearance({ name: "" }).name, DEFAULT_APPEARANCE.name);
  assert.equal(normalizeAppearance({ name: "   " }).name, DEFAULT_APPEARANCE.name);
  assert.equal(normalizeAppearance({ name: "<b>Bob</b>" }).name, "bBobb");
  assert.equal(normalizeAppearance({ name: "Zoë  O'Neil-2" }).name, "Zoë O'Neil-2");
  for (const name of ["नमस्ते", "น้ำใจ", "Ana\u0308"]) assert.equal(cleanName(name), name, "a letter keeps its marks");
  assert.equal([...cleanName("𝒜".repeat(NAME_MAX + 1))].length, NAME_MAX, "and is never cut in half");
  assert.equal(cleanName("🐧!"), "");
  assert.equal(normalizeAppearance({ name: "x".repeat(50) }).name.length, NAME_MAX);
  assert.equal(normalizeAppearance({ name: 123 }).name, "123");
});

test("random appearances are always valid and cover every option", () => {
  const seen = Object.fromEntries(PARTS.map(([key]) => [key, new Set()]));
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 500; i++) {
    const a = randomAppearance(random, "Pip");
    assert.deepEqual(normalizeAppearance(a), a);
    assert.equal(a.name, "Pip");
    for (const [key] of PARTS) seen[key].add(a[key]);
  }
  for (const [key, , choices] of PARTS) assert.equal(seen[key].size, choices.length, key);
  assert.deepEqual(normalizeAppearance(randomAppearance(() => 1)), randomAppearance(() => 1), "random() returning 1 stays in range");
});

test("save then load round-trips", () => {
  const storage = fakeStorage();
  assert.equal(loadAppearance(storage), null, "nothing saved yet");
  const look = { name: "Byte", guy: "wisp", color: "violet", eyes: "glasses", hat: "cowboy" };
  assert.equal(saveAppearance(storage, look), true);
  assert.deepEqual(loadAppearance(storage), look);
});

test("broken or missing storage is survivable", () => {
  const storage = fakeStorage();
  storage.setItem("shellmate.pet.v2", "{not json");
  assert.equal(loadAppearance(storage), null);
  storage.setItem("shellmate.pet.v2", JSON.stringify({ color: "plaid", name: "Q" }));
  assert.deepEqual(loadAppearance(storage), { ...DEFAULT_APPEARANCE, name: "Q" });
  const hostile = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("full"); } };
  assert.equal(loadAppearance(hostile), null);
  assert.equal(saveAppearance(hostile, DEFAULT_APPEARANCE), false);
  assert.equal(loadAppearance(null), null);
  assert.equal(saveAppearance(null, DEFAULT_APPEARANCE), false);
});

test("a mate saved as a guy there no longer is comes back as the one who took his place", () => {
  assert.deepEqual(normalizeAppearance({ name: "Bo", guy: "gopher", color: "tan", eyes: "round", hat: "cap" }), { ...normalizeAppearance({ name: "Bo", guy: "meerkat", color: "tan", eyes: "round", hat: "cap" }) });
  assert.equal(normalizeAppearance({ guy: "gopher" }).guy, "meerkat");
});
