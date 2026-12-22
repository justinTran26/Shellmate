import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_ASK_MS, Demo } from "../src/demo.js";
import { LivePlayer } from "../src/liveplayer.js";

/** A demo with a page behind it: what each pet is doing, and what is being asked. */
function watch() {
  let time = 1e12;
  const now = () => time, told = [], pets = new Map(), asks = new Map();
  const demo = new Demo((name, data) => {
    told.push(name);
    if (name === "session") pets.set(data.s, { project: data.project, player: new LivePlayer({ now }), seen: new Set() });
    if (name === "e") pets.get(data.s).player.push(data);
    if (name === "ask") asks.set(data.id, data);
    if (name === "ask_done") asks.delete(data.id);
  }, { now });
  const run = (seconds, each = () => {}) => {
    for (let i = 0; i < seconds * 10; i++) {
      time += 100;
      demo.step(100);
      for (const pet of pets.values()) { pet.player.step(); pet.seen.add(pet.player.snapshot().state); }
      each();
    }
  };
  const pet = project => [...pets.values()].find(one => one.project === project);
  return { demo, told, pets, asks, run, pet };
}

test("the demo opens as the server does, with more than one session at once, and the others join", () => {
  const { told, pets, run } = watch();
  assert.equal(told[0], "hello");
  assert.equal(told[told.length - 1], "ready");
  assert.equal(pets.size, 3);
  run(15);
  assert.equal(pets.size, 5);
});

test("left alone it keeps going, and shows most of what a pet can do", () => {
  const { pets, asks, run } = watch();
  let most = 0;
  run(300, () => { most = Math.max(most, asks.size); });
  const seen = new Set([...pets.values()].flatMap(pet => [...pet.seen]));
  for (const state of ["working", "talking", "waiting", "sad", "party", "dizzy", "sick", "idle", "asleep"]) assert.ok(seen.has(state), state);
  assert.equal(most, 2, "a permission prompt and a question");
  for (const pet of pets.values()) assert.ok(pet.player.pet.spent > 0, pet.project);
});

test("a click is taken as in live mode: allowed, denied or answered, and he stops waiting", () => {
  for (const [kind, action] of [["permission", "allow"], ["permission", "deny"], ["permission", "pass"], ["question", "answer"]]) {
    const { demo, asks, run, pets } = watch(), find = () => [...asks.values()].find(ask => ask.kind === kind);
    for (let i = 0; i < 40 && !find(); i++) run(1);
    const ask = find(), pet = pets.get(ask.s).player;
    assert.equal(pet.snapshot().state, "waiting", kind);
    demo.answer(ask.id, { action, picks: [0] });
    assert.ok(!asks.has(ask.id));
    demo.answer(ask.id, { action });   // a second click does nothing
    run(4);
    assert.notEqual(pet.snapshot().state, "waiting", action);
  }
});

test("a request nobody answers does not hold the demo up for ever", () => {
  const { asks, run, pet } = watch();
  while (!asks.size) run(1);
  const [id] = asks.keys();
  run(DEMO_ASK_MS / 1000 + 5);
  assert.ok(!asks.has(id));
  assert.notEqual(pet("api-server").player.snapshot().state, "waiting");
});
