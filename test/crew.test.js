import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE, normalizeAppearance } from "../src/appearance.js";
import { CREW_MAX, Crew, recruit } from "../src/crew.js";

const memory = (start = {}) => { const kept = { ...start }; return { kept, getItem: key => kept[key] ?? null, setItem(key, value) { kept[key] = value; } }; };
const mine = { ...DEFAULT_APPEARANCE, name: "Bolt" };

test("the first project gets the pet you built, and every project keeps its own", () => {
  const storage = memory(), crew = new Crew(storage);
  const a = crew.join("shop", [], mine), b = crew.join("blog", [a], mine);
  assert.equal(a.look, mine);
  assert.ok(crew.isMine(a.place));
  assert.notEqual(b.look.name, mine.name);
  // Another day, another order: each is back where he was.
  const later = new Crew(storage), b2 = later.join("blog", [], mine), a2 = later.join("shop", [b2], mine);
  assert.deepEqual([a2, b2], [a, b]);
  assert.ok(!JSON.stringify(storage.kept).includes("shop"), "the names of your folders are not written down");
});

test("two sessions in one project get a pet each", () => {
  const crew = new Crew(memory()), one = crew.join("shop", [], mine), two = crew.join("shop", [one], mine);
  assert.notEqual(one.place, two.place);
  assert.notEqual(one.look.guy, two.look.guy);
});

test("those on screen together are told apart: every guy once before any comes twice, no colour or name twice", () => {
  const present = [{ place: "x", look: mine }];
  for (let i = 0; i < 7; i++) present.push({ place: "p" + i, look: recruit("project " + i, present.map(p => p.look)) });
  const looks = present.map(p => p.look), count = key => new Set(looks.map(look => look[key])).size;
  assert.equal(new Set(looks.slice(0, 4).map(look => look.guy)).size, 4);
  assert.equal(count("color"), 8);
  assert.equal(count("name"), 8);
  for (const look of looks) assert.deepEqual(normalizeAppearance(look), look, "a look the builder could have made");
});

test("a pet given another look keeps it", () => {
  const storage = memory(), crew = new Crew(storage), a = crew.join("shop", [], mine), b = crew.join("blog", [a], mine);
  crew.dress(b.place, { ...b.look, hat: "cowboy", name: "Hank" });
  const again = new Crew(storage).join("blog", [], mine);
  assert.deepEqual([again.look.hat, again.look.name], ["cowboy", "Hank"]);
});

test("only so many projects are remembered, and yours never loses its place to the others", () => {
  const storage = memory(), crew = new Crew(storage), first = crew.join("project 0", [], mine);
  for (let i = 1; i < CREW_MAX + 10; i++) crew.join("project " + i, [], mine);
  assert.equal(crew.members.size, CREW_MAX);
  assert.ok(crew.isMine(first.place));
});

test("storage that is missing, full or damaged is no trouble", () => {
  const broken = { getItem() { throw new Error("no"); }, setItem() { throw new Error("full"); } };
  for (const storage of [null, broken, memory({ "shellmate.crew.v1": "{nonsense" }), memory({ "shellmate.crew.v1": "[1,null,[2],[\"a\",7]]" })]) {
    const crew = new Crew(storage), a = crew.join("shop", [], mine);
    assert.ok(a.look.name);
    assert.deepEqual(normalizeAppearance(crew.join("blog", [a], mine).look).guy, crew.join("blog", [a], mine).look.guy);
  }
});
