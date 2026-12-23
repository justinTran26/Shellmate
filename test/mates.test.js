import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE } from "../src/appearance.js";
import { FRESH_MS, MATES_MAX, OTHERS_MAX, cardOf, crowd, draftFor, homeOf, offers, readCard, readMates, withMate } from "../src/mates.js";

const mate = (id, home = "", look = {}) => ({ id, home, look: { ...DEFAULT_APPEARANCE, ...look } });
const scene = { state: "working", tool: "Bash", variant: "test", settled: false, hatching: false, babies: 0, mood: 1, energy: 1, fullness: 0.4, label: "Running the tests", detail: "npm test -- secret", needsYou: false };
const NOW = 1_000_000;
const card = (id, more = {}, doing = {}) => readCard(id, { ...cardOf({ mate: "m" + id, look: DEFAULT_APPEARANCE, project: "shop", since: 0, scene: { ...scene, ...doing } }, NOW), ...more });

test("mates come back as they were saved, and nonsense does not", () => {
  const saved = [mate("a", homeOf("shop"), { name: "Bo", guy: "dino" }), mate("b")];
  assert.deepEqual(readMates(JSON.parse(JSON.stringify(saved))), saved);
  for (const bad of [undefined, null, "x", {}, [null, 3, {}, { id: 7 }]]) assert.deepEqual(readMates(bad), []);
  assert.equal(readMates([{ id: "a", look: { guy: "shark" } }])[0].look.guy, DEFAULT_APPEARANCE.guy);
});

test("changing a mate does not make a second one, and the list does not grow for ever", () => {
  const two = withMate([mate("a"), mate("b")], mate("a", "", { name: "Bo" }));
  assert.deepEqual(two.map(m => [m.id, m.look.name]), [["b", "Pip"], ["a", "Bo"]]);
  let all = [];
  for (let i = 0; i <= MATES_MAX; i++) all = withMate(all, mate("m" + i));
  assert.equal(all.length, MATES_MAX);
  assert.equal(all[0].id, "m1");
});

test("a project's own mate is offered first, and nobody who is already out", () => {
  const shop = homeOf("shop"), all = [mate("a", shop), mate("b"), mate("c"), mate("d", shop)];
  assert.deepEqual(offers(all, shop).map(m => m.id), ["d", "a", "c", "b"]);
  assert.deepEqual(offers(all, shop, ["d", "c"]).map(m => m.id), ["a", "b"]);
  assert.doesNotMatch(shop, /shop/);
});

test("the first design starts plain, and later ones start as somebody else", () => {
  assert.deepEqual(draftFor([]), DEFAULT_APPEARANCE);
  const next = draftFor([mate("a")]);
  assert.notEqual(next.guy, DEFAULT_APPEARANCE.guy);
  assert.notEqual(next.name, DEFAULT_APPEARANCE.name);
});

test("other sessions are told what kind of thing he is doing, never which file or command", () => {
  assert.doesNotMatch(JSON.stringify(cardOf({ mate: "a", look: DEFAULT_APPEARANCE, project: "shop", since: 0, scene }, NOW)), /secret|npm|detail/);
});

test("a card this version cannot draw is left out, and a strange one is made safe", () => {
  for (const bad of [null, "x", {}, { at: NOW }, { at: NOW, scene: { state: "flying" } }, { scene: { state: "idle" } }]) assert.equal(readCard("a", bad), null);
  const odd = readCard("a", { at: NOW, scene: { state: "idle", babies: 1e9, mood: 7, label: {} } });
  assert.deepEqual([odd.scene.babies, odd.scene.mood, odd.scene.label, odd.look.guy], [9, 1, "", DEFAULT_APPEARANCE.guy]);
});

test("the others stand in the order they came, without you and without those who are gone", () => {
  const cards = [card("me"), card("late", { since: 9 }), card("early", { since: 1 }), card("gone", { at: NOW - FRESH_MS })];
  assert.deepEqual(crowd(cards, "me", NOW), { shown: [cards[2], cards[1]], more: 0 });
});

test("in a crowd, whoever needs you is always among those shown", () => {
  const cards = Array.from({ length: OTHERS_MAX + 3 }, (_, i) => card("s" + i, { since: i }, { needsYou: i === OTHERS_MAX + 2 }));
  const { shown, more } = crowd(cards, "me", NOW);
  assert.equal(shown.length, OTHERS_MAX);
  assert.equal(more, 3);
  assert.equal(shown.at(-1).id, "s" + (OTHERS_MAX + 2));
  assert.equal(new Set(shown.map(c => c.id)).size, OTHERS_MAX);
});
