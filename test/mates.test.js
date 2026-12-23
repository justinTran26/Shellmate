import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE } from "../src/appearance.js";
import { FRESH_MS, HOMES_MAX, MATES_MAX, OTHERS_MAX, cardOf, crowd, draftFor, homeOf, lineUp, linkTo, moveIn, offers, readCard, readMates } from "../src/mates.js";

const mate = (id, homes = [], look = {}) => ({ id, homes, look: { ...DEFAULT_APPEARANCE, ...look } });
const scene = { state: "working", tool: "Bash", variant: "test", settled: false, hatching: false, babies: 0, mood: 1, energy: 1, fullness: 0.4, label: "Running the tests", detail: "npm test -- secret", needsYou: false };
const NOW = 1_000_000;
const card = (id, more = {}, doing = {}) => readCard(id, { ...cardOf({ mate: "m" + id, look: DEFAULT_APPEARANCE, project: "shop", since: 0, scene: { ...scene, ...doing } }, NOW), ...more });

test("mates come back as they were saved, and nonsense does not", () => {
  const saved = [mate("a", [homeOf("shop")], { name: "Bo", guy: "dino" }), mate("b")];
  assert.deepEqual(readMates(JSON.parse(JSON.stringify(saved))), saved);
  for (const bad of [undefined, null, "x", {}, [null, 3, {}, { id: 7 }]]) assert.deepEqual(readMates(bad), []);
  assert.equal(readMates([{ id: "a", look: { guy: "shark" } }])[0].look.guy, DEFAULT_APPEARANCE.guy);
});

test("a mate of the version before keeps his project", () => {
  assert.deepEqual(readMates([{ id: "a", home: "h1", look: {} }, { id: "b", home: "", look: {} }]).map(m => m.homes), [["h1"], []]);
});

test("changing a mate does not make a second one, and neither list grows for ever", () => {
  const two = moveIn([mate("a"), mate("b")], mate("a", [], { name: "Bo" }), "h");
  assert.deepEqual(two.map(m => [m.id, m.look.name]), [["b", "Pip"], ["a", "Bo"]]);
  let all = [];
  for (let i = 0; i <= MATES_MAX; i++) all = moveIn(all, mate("m" + i), "h");
  assert.equal(all.length, MATES_MAX);
  assert.equal(all[0].id, "m1");
  let one = [mate("a")];
  for (let i = 0; i <= HOMES_MAX; i++) one = moveIn(one, one[0], "h" + i);
  assert.deepEqual([one[0].homes.length, one[0].homes[0]], [HOMES_MAX, "h1"]);
});

test("a mate can have many projects, and leaves only the one he is swapped out of", () => {
  const homes = all => Object.fromEntries(all.map(m => [m.id, m.homes]));
  const all = moveIn(moveIn([mate("a"), mate("b")], mate("a"), "shop"), mate("a"), "blog");
  assert.deepEqual(homes(all), { a: ["shop", "blog"], b: [] });
  assert.deepEqual(homes(moveIn(all, mate("b"), "shop", "a")), { a: ["blog"], b: ["shop"] });
});

test("a project's own mate comes first, then the latest seen", () => {
  const shop = homeOf("shop"), all = [mate("a", [shop]), mate("b"), mate("c"), mate("d", [shop])];
  assert.deepEqual(offers(all, shop).map(m => m.id), ["d", "a", "c", "b"]);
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

const ids = cards => cards.map(c => c.id);

test("the chats that matter come first: who needs you, who is at work, who finished last; not yours, nor any that are gone", () => {
  const cards = [card("me"), card("long done", { quiet: 5 }), card("just done", { quiet: 9 }), card("working"), card("asking", {}, { needsYou: true }), card("gone", { at: NOW - FRESH_MS })];
  assert.deepEqual(ids(crowd(cards, "me", NOW)), ["asking", "working", "just done", "long done"]);
  assert.equal(crowd(Array.from({ length: 1000 }, (_, i) => card("s" + i)), "me", NOW).length, OTHERS_MAX);
});

test("they keep their places, stand closer when it gets tight, and those who matter most stay", () => {
  const some = n => crowd(Array.from({ length: n }, (_, i) => card("s" + i, { since: i }, { needsYou: i === n - 1 })), "me", NOW);
  assert.deepEqual([lineUp(some(2), 100).isCompact, ids(lineUp(some(2), 100).shown)], [false, ["s0", "s1"]]);
  assert.deepEqual([lineUp(some(4), 110).isCompact, ids(lineUp(some(4), 110).shown)], [true, ["s0", "s1", "s2", "s3"]]);
  assert.deepEqual(ids(lineUp(some(4), 75).shown), ["s0", "s3"]);
  assert.equal(lineUp(some(3), 100, true).isCompact, false);   // the row is all theirs
  for (const columns of [undefined, NaN, 0, 10]) assert.ok(lineUp(some(4), columns).shown.length >= 1);
});

test("a chat is opened by the app's own id for it, and by nothing else", () => {
  const id = "local_00000000-0000-4000-8000-000000000000";
  assert.equal(linkTo(id), "claude://code/continue?session=" + id);
  for (const bad of [undefined, "", "last", "https://evil.example", "-a", id + "&x=1", id + "\n", "../" + id]) {
    assert.equal(linkTo(bad), "");
    assert.equal(card("a", { link: bad }).link, "");
  }
});
