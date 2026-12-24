import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE, withGuy } from "../src/appearance.js";
import { GUYS } from "../src/guys.js";
import { DETAIL_MAX } from "../src/labels.js";
import { BOARD_MAX, FRESH_MS, HOMES_MAX, LOW, MATES_MAX, NAMED_MAX, NARROW, OTHERS_MAX, REST_MS, ROOM, STUCK_MS, asSaved, asTheyAre, boardOf, callersIn, cardOf, choicesIn, crowd, draftFor, homeOf, isAsked, isDone, mayGo, isStuck, lastUses, lineUp, linkTo, moveIn, offers, readCard, readMates, restAfter, restyled, standIn, stillOut } from "../src/mates.js";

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

test("whoever you have already, a design starts with every guy as he comes: his own colour and eyes, and no hat", () => {
  const looks = Object.entries(GUYS).map(([guy, { color, eyes }]) => ({ guy, color, eyes, hat: "none" }));
  for (let n = 0; n <= 2 * looks.length; n++) {
    const { name, ...draft } = draftFor(Array.from({ length: n }, (_, i) => mate("m" + i, [], looks[i % looks.length])));
    assert.ok(name);
    for (const look of looks) assert.deepEqual(withGuy(draft, look.guy), look, `${look.guy}, with ${n} mates`);
  }
});

test("other sessions are told what kind of thing he is doing, never which file or command", () => {
  assert.doesNotMatch(JSON.stringify(cardOf({ mate: "a", look: DEFAULT_APPEARANCE, project: "shop", since: 0, scene }, NOW)), /secret|npm|detail/);
});

test("a card this version cannot draw is left out, and a strange one is made safe", () => {
  for (const bad of [null, "x", {}, { at: NOW }, { at: NOW, scene: { state: "flying" } }, { scene: { state: "idle" } }]) assert.equal(readCard("a", bad), null);
  const odd = readCard("a", { at: NOW, scene: { state: "idle", babies: 1e9, mood: 7, label: {} } });
  assert.deepEqual([odd.scene.babies, odd.scene.mood, odd.scene.label, odd.look.guy], [9, 1, "", DEFAULT_APPEARANCE.guy]);
  assert.deepEqual([odd.scene.stuffed, odd.scene.wear, odd.scene.take, odd.scene.from], [false, "", 0, 0], "a card of the version before says nothing about these");
  assert.deepEqual([card("a", {}, { take: 7, from: 480 }).scene, card("a", {}, { take: -1, from: "x" }).scene].map(({ take, from }) => [take, from]), [[7, 480], [0, 0]]);
});

const ids = cards => cards.map(c => c.id);

test("the chats that matter come first: who needs you, who is at work, who finished last; not yours, nor any that are gone", () => {
  const cards = [card("me"), card("long done", { quiet: 5 }), card("just done", { quiet: 9 }), card("working"), card("asking", {}, { needsYou: true }), card("gone", { at: NOW - FRESH_MS })];
  assert.deepEqual(ids(crowd(cards, "me", NOW).cards), ["asking", "working", "just done", "long done"]);
  const lots = crowd(Array.from({ length: 1000 }, (_, i) => card("s" + i, {}, { needsYou: i < 6 })), "me", NOW);
  assert.deepEqual([lots.cards.length, lots.more, lots.needing], [OTHERS_MAX, 1000 - OTHERS_MAX, 6 - OTHERS_MAX]);
});

test("chats without a mate are all there, each by its own name, and nobody is at work in them", () => {
  const egg = (id, more = {}, doing = {}) => card(id, { mate: "", ...more }, doing), all = crowd([egg("a"), egg("b", { used: 9 }), egg("c", { used: 9, quiet: 5 }), card("d")], "me", NOW);
  assert.deepEqual([ids(all.cards), all.busy], [["a", "b", "d", "c"], ["md"]]);
  assert.equal(lastUses([egg("a")], NOW).size, 0);
  const names = callersIn({ cards: [egg("a", { title: "Fix the till" }, { needsYou: true }), egg("b", {}, { needsYou: true })], needing: 0 });
  assert.deepEqual(names, ["Fix the till", "shop"]);
});

test("a chat that an error stopped comes after those that ask you something and before those at work, and waits for longer", () => {
  const stopped = card("stopped", { quiet: 5 }, { state: "sick", needsYou: true });
  assert.deepEqual(ids(crowd([card("working"), card("done", { quiet: 9 }), stopped, card("asking", {}, { needsYou: true })], "me", NOW).cards), ["asking", "stopped", "working", "done"]);
  assert.deepEqual([isStuck(stopped.scene), restAfter(stopped.scene), restAfter(scene)], [true, STUCK_MS, REST_MS]);
  assert.equal(isStuck(card("asking", {}, { needsYou: true }).scene), false);
});

test("a mate can be sent home once his work is done, and not before", () => {
  const how = (rest, quiet = 5, needsYou = false) => { const one = card("a", { quiet }, { rest, needsYou }); return [mayGo(one), isDone(one)]; };
  assert.deepEqual(["done", "stopped", "later", ""].map(rest => how(rest)), [[true, true], [true, false], [true, false], [false, false]], "what you stopped is not done, nor what is to go on");
  assert.deepEqual([how("done", 0), how("done", 5, true), how("nonsense")], [[false, false], [false, false], [false, false]]);
  // A chat with a version before this was said is known by how he looks.
  const before = (state, variant) => { const { rest, ...old } = card("a").scene; assert.equal(rest, ""); return readCard("a", { ...card("a"), quiet: 5, scene: { ...old, state, variant } }).scene.rest; };
  assert.deepEqual([before("idle", "done"), before("asleep", "nap"), before("idle", "stopped"), before("idle", "calm"), before("working", "test")], ["done", "done", "stopped", "", ""]);
});

test("whoever was sent home stays away until something happens in his chat", () => {
  const sent = new Map([["a", 10], ["b", 10], ["c", 10]]);
  assert.deepEqual(ids(stillOut([card("a", { quiet: 5 }), card("b", { quiet: 15 }), card("c"), card("d", { quiet: 5 })], sent)), ["b", "c", "d"]);
});

test("those there is no room for are named when you ask, but never a thousand of them", () => {
  const all = Array.from({ length: 1000 }, (_, i) => card("s" + i, { since: i }, { needsYou: i === 999 })), closed = crowd(all, "me", NOW), open = crowd(all, "me", NOW, NAMED_MAX);
  assert.deepEqual([closed.rest.length, open.rest.length, open.more, open.cards], [0, NAMED_MAX, 1000 - OTHERS_MAX, closed.cards]);
  for (let columns = 1; columns <= 250; columns++) {
    const { shown, hidden } = lineUp(open, columns), both = ids([...shown, ...hidden]);
    assert.deepEqual([...both].sort(), ids([...open.cards, ...open.rest]).sort(), `nobody twice, nobody lost: ${columns}`);
  }
});

test("one mate, one chat: he is where you used him last, at work in the other one or not", () => {
  const bob = (id, used, quiet = 0, more = {}) => card(id, { mate: "bob", used, quiet, ...more }), seen = cards => ids(crowd(cards, "me", NOW).cards);
  assert.deepEqual(seen([bob("old", 10, 20), bob("new", 30)]), ["new"]);
  assert.deepEqual(seen([bob("old", 10), bob("new", 30, 40)]), ["new"]);
  assert.deepEqual(seen([bob("old", 10), bob("me", 30)]), []);   // that may be this very chat
  assert.deepEqual(seen([bob("old", 10), card("new", { mate: "pip", used: 30 })]), ["new", "old"]);
  assert.deepEqual(seen([bob("old", 10), bob("gone", 30, 0, { at: NOW - FRESH_MS })]), ["old"]);
  assert.deepEqual(seen([bob("a", 10), bob("b", 10), bob("c", 10)]), ["c"]);   // at the very same moment: still only one
  assert.equal(readCard("a", { at: NOW, since: 7, scene: { state: "idle" } }).used, 7);   // a card of the version before
});

test("a mate who is free is offered before one who would have to leave his work", () => {
  const shop = homeOf("shop"), all = [mate("a", [shop]), mate("b"), mate("c"), mate("d", [shop])];
  assert.deepEqual(offers(all, shop, { busy: ["d", "c"] }).map(m => m.id), ["a", "b", "d", "c"]);
  assert.deepEqual(offers(all, shop, { busy: ["d"], taken: ["a", "d"] }).map(m => m.id), ["c", "b", "a", "d"], "then one who is done there, and one at work last");
  assert.deepEqual(offers([mate("a", [shop])], shop, { busy: ["a"], taken: ["a"] }).map(m => m.id), ["a"]);   // he is all you have
});

test("whoever takes over is in no other chat, not even one that is done", () => {
  const shop = homeOf("shop"), all = [mate("a"), mate("b"), mate("c", [shop])], uses = (...cards) => lastUses(cards, NOW), at = (id, more = {}) => card("in " + id, { mate: id, ...more });
  assert.equal(standIn(all, shop, uses(at("a"))).id, "c");
  assert.equal(standIn(all, shop, uses(at("a"), at("c", { quiet: 5 }))).id, "b");
  assert.equal(standIn(all, shop, uses(at("a"), at("b"), at("c"))), undefined);
  assert.equal(standIn(all, shop, uses(at("a"), at("b"), at("c", { at: NOW - FRESH_MS }))).id, "c");   // that chat is gone
});

test("the mates at work in other chats are known, each of them once, however many chats there are", () => {
  const busy = cards => crowd(cards, "me", NOW).busy;
  assert.deepEqual(busy([card("a", { mate: "pip" }), card("b", { mate: "bob" }), card("c", { mate: "bob" }), card("d", { mate: "bit", quiet: 5 }), card("me", { mate: "zed" })]), ["bob", "pip"]);
  assert.equal(busy(Array.from({ length: 9 }, (_, i) => card("s" + i))).length, 9);
});

test("they keep their places, stand closer when it gets tight, and those who matter most stay", () => {
  const some = n => crowd(Array.from({ length: n }, (_, i) => card("s" + i, { since: i }, { needsYou: i === n - 1 })), "me", NOW);
  assert.deepEqual([lineUp(some(2), 120).isCompact, ids(lineUp(some(2), 120).shown)], [false, ["s0", "s1"]]);
  assert.deepEqual([lineUp(some(4), 110).isCompact, ids(lineUp(some(4), 110).shown)], [true, ["s0", "s1", "s2", "s3"]]);
  assert.deepEqual(ids(lineUp(some(4), 85).shown), ["s0", "s3"]);
  assert.equal(lineUp(some(3), 112, true).isCompact, false);   // the row is all theirs
  assert.deepEqual(ids(lineUp(some(3), 75).shown), ["s0", "s1", "s2"]);   // three chats beside yours in a window of a usual width
  assert.deepEqual([75, 85, 120].map(columns => lineUp(some(3), columns).each), [ROOM.compact, ROOM.compactMost, ROOM.compactMost]);   // room to spare goes to their words first
  for (const columns of [undefined, NaN, 0]) assert.equal(lineUp(some(4), columns).shown.length, 4);
  const { shown, more, words, each } = lineUp(some(4), 10);
  assert.deepEqual([shown.length, more, words, each], [0, 4, ROOM.words, ROOM.compact]);   // narrower than any window
});

test("those who do not fit are counted, and so are those of them who need you", () => {
  const some = (n, needing) => crowd(Array.from({ length: n }, (_, i) => card("s" + i, { since: i }, { needsYou: i < needing })), "me", NOW);
  const said = (...args) => { const { shown, more, needing } = lineUp(...args); return [shown.length, more, needing]; };
  assert.deepEqual(said(some(4, 1), 110), [4, 0, 0]);
  assert.deepEqual(said(some(4, 1), 86), [3, 1, 0]);
  assert.deepEqual(said(some(4, 4), 85), [2, 2, 2]);
  assert.deepEqual(said(some(9, 6), 300), [4, 5, 2]);   // four at most, however wide it is
  assert.deepEqual(said(some(9, 0), 60), [1, 8, 0]);
  assert.deepEqual(said(some(9, 0), 59), [1, 8, 0]);    // no room to say so in the row: it goes into the corner
  assert.deepEqual(said(some(4, 0), 65), [1, 3, 0]);    // two would fit, but a row that hides somebody says so
  for (let columns = Math.ceil(ROOM.compact + ROOM.more + ROOM.close); columns <= 250; columns++) {
    const { shown, more, needing } = lineUp(some(6, 6), columns);
    assert.deepEqual([shown.length + more, needing], [6, 6 - shown.length], `resizing never loses the count: ${columns}`);
  }
});

test("a narrow chat shows two mates at most, yours among them, and never loses anybody", () => {
  const some = (n, needing = 0) => crowd(Array.from({ length: n }, (_, i) => card("s" + i, { since: i }, { needsYou: i < needing })), "me", NOW);
  for (let n = 0; n <= 9; n++) for (let columns = 26; columns < NARROW; columns++) for (const isAlone of columns < LOW ? [false, true] : [false]) {
    const { isInCorner, shown, more } = lineUp(some(n), columns, isAlone);
    assert.ok(shown.length + (isAlone ? 0 : 1) <= 2, `${n} in ${columns}`);
    assert.deepEqual([shown.length + more, isInCorner], [n, !isAlone]);
  }
  const at = (columns, ...of) => { const { shown, more, needing } = lineUp(some(...of), columns); return [ids(shown), more, needing]; };
  assert.deepEqual([at(37, 3), at(50, 1), at(52, 1), at(52, 3, 2)], [[[], 3, 0], [[], 1, 0], [["s0"], 0, 0], [["s0"], 2, 1]], "whoever matters most is the one beside yours");
  assert.equal(lineUp(some(3), NARROW).isInCorner, false);
});

test("the count never pushes the row onto another line, and nobody is lost from it", () => {
  for (const isAlone of [false, true]) for (let n = 1; n <= 7; n++) for (let columns = 1; columns <= 250; columns++) {
    const others = crowd(Array.from({ length: n }, (_, i) => card("s" + i)), "me", NOW), { isInCorner, each, shown, more } = lineUp(others, columns, isAlone);
    const mates = shown.length * each, mine = isAlone ? 0 : ROOM.mine;
    if (columns < ROOM.compact + ROOM.more + ROOM.close) continue;   // narrower than any window
    assert.equal(shown.length + more, n);
    if (columns >= mine + ROOM.close) assert.ok(mine + mates + (more && !isInCorner ? ROOM.more : 0) + ROOM.close <= columns + 1e-9, `${n} in ${columns}`);   // nobody is under the X
  }
  // His words take what is left, and no more than that.
  for (let n = 0; n <= 7; n++) for (let columns = 1; columns <= 250; columns++) {
    const { isInCorner, each, shown, more, words } = lineUp(crowd(Array.from({ length: n }, (_, i) => card("s" + i)), "me", NOW), columns);
    const rest = shown.length * each + (more && !isInCorner ? ROOM.more : 0);
    assert.ok(words >= ROOM.words && words <= DETAIL_MAX);
    if (words > ROOM.words) assert.ok(ROOM.mine - ROOM.words + words + rest + ROOM.close <= columns + 1e-9, `${n} in ${columns}`);
  }
});

test("the mates to choose from fill a line, with the count of the rest at the end of it, and two in a narrow window", () => {
  assert.equal(choicesIn(3, 75), 3);
  assert.equal(choicesIn(8, 75), 8);     // all of them, so there is nothing to count
  assert.equal(choicesIn(12, 75), 7);
  assert.equal(choicesIn(12, 37), 7);    // four, then three and the count
  for (const columns of [undefined, NaN, 0, 5]) assert.ok(choicesIn(9, columns) >= 1);
  for (let columns = 37; columns <= 250; columns++) for (let n = 1; n <= 30; n++) {
    const offered = choicesIn(n, columns), line = Math.floor(columns / ROOM.choice);
    assert.ok(offered <= n && Math.ceil((offered + (offered < n)) / line) <= (line < 6 ? 2 : 1), `${n} in ${columns}`);
  }
});

test("his words have the whole row when he is by himself, and what the others leave when he is not", () => {
  const none = crowd([], "me", NOW), one = crowd([card("a")], "me", NOW), words = (others, columns) => lineUp(others, columns).words;
  const near = (is, should) => assert.ok(Math.abs(is - should) < 1e-9, `${is}, not ${should}`);
  near(words(none, 58), 58 - ROOM.close - (ROOM.mine - ROOM.words));
  for (const columns of [100, 400, undefined, NaN, 0]) assert.equal(words(none, columns), DETAIL_MAX);
  assert.equal(words(none, 20), ROOM.words);
  assert.ok(words(one, 52) < ROOM.words + 1);   // no room to spare beside the other one
  near(words(one, 60), ROOM.words + 60 - ROOM.close - ROOM.mine - ROOM.compactMost);
  near(words(one, 80), ROOM.words + 80 - ROOM.close - ROOM.mine - ROOM.roomy);
  assert.equal(words(one, 400), DETAIL_MAX);
});

test("mates on screen are brought up to date, and left alone when nothing about them has changed", () => {
  const before = [mate("a"), mate("b")], bobby = mate("b", ["h"], { name: "Bobby" });
  assert.equal(asTheyAre(before, [mate("b", ["h"]), mate("a")]), before);   // another project is nothing to see
  assert.equal(asTheyAre(before, []), before);
  assert.deepEqual(asTheyAre(before, [bobby, mate("c")]), [before[0], bobby]);
});

test("a chat is opened by the app's own id for it, and by nothing else", () => {
  const id = "local_00000000-0000-4000-8000-000000000000";
  assert.equal(linkTo(id), "claude://code/continue?session=" + id);
  for (const bad of [undefined, "", "last", "https://evil.example", "-a", id + "&x=1", id + "\n", "../" + id]) {
    assert.equal(linkTo(bad), "");
    assert.equal(card("a", { link: bad }).link, "");
  }
});

test("how he looks is told too, and who needs you is known by name as far as they are shown", () => {
  const { scene: told } = card("a", {}, { stuffed: true, wear: "crown" });
  assert.deepEqual([told.stuffed, told.wear], [true, "crown"]);
  const named = (id, name, needsYou) => ({ ...card(id, {}, { needsYou }), look: { ...DEFAULT_APPEARANCE, name } });
  assert.deepEqual(callersIn({ cards: [named("a", "Bo", true), named("b", "Zed", false)], needing: 0 }), ["Bo"]);
  assert.equal(callersIn({ cards: [named("a", "Bo", true)], needing: 2 }).length, 3);
});

const ASKED = { state: "waiting", tool: "", variant: "question", label: "Waiting for you", detail: "Commit this work?", needsYou: true };

test("a chat that ended with a question comes after those that stand still, and before the rest", () => {
  const cards = [card("quiet", { quiet: NOW - 1000 }), card("busy"), card("asked", {}, ASKED), card("stands", {}, { state: "waiting", variant: "notice", needsYou: true }), card("error", {}, { state: "sick", variant: "thermometer", needsYou: true })];
  const seen = crowd(cards, NOW);
  assert.deepEqual([...seen.cards, ...seen.rest].map(c => c.id).slice(0, 5), ["stands", "asked", "error", "busy", "quiet"].slice(0, [...seen.cards, ...seen.rest].length));
  assert.ok(isAsked(card("a", {}, ASKED).scene));
  assert.ok(!isAsked(card("b", {}, { state: "waiting", variant: "notice", needsYou: true }).scene));
  assert.equal(restAfter(card("a", {}, ASKED).scene), STUCK_MS);
});

test("other chats are told that he needs you, and never what he asked", () => {
  assert.ok(!JSON.stringify(card("a", {}, ASKED)).includes("Commit this work"));
});

const MIN = 60000, LATER = 400 * MIN;
const seenAt = (id, more = {}, doing = {}) => card(id, { at: LATER, ...more }, doing), OVER = { state: "idle", tool: "", variant: "done", rest: "done" };

test("the dashboard has every chat, by what it is to you, and since when", () => {
  const board = boardOf([
    seenAt("over", { quiet: LATER - 4 * MIN }, OVER), seenAt("ready", { quiet: LATER - MIN }, { ...OVER, variant: "still", rest: "" }), seenAt("busy", { used: LATER - 6 * MIN }),
    seenAt("asks", { waits: LATER - 130 * MIN }, { state: "waiting", needsYou: true }), seenAt("old", { at: 0 }), seenAt("before", { waits: 0, quiet: 0 }, { state: "waiting", needsYou: true }),
  ], "busy", LATER);
  assert.deepEqual(board.chats.map(c => [c.id, c.group, c.minutes, c.isHere]), [
    ["asks", "needs", 130, false], ["before", "needs", -1, false], ["busy", "working", 6, true], ["over", "done", 4, false], ["ready", "ready", -1, false],
  ]);
  assert.equal(board.more, 0);
  const groups = ["later", "stopped"].map(rest => boardOf([seenAt("a", { quiet: LATER - MIN }, { ...OVER, rest })], "me", LATER).chats[0].group);
  assert.deepEqual(groups, ["working", "ready"], "only what is done is under Done");
});

test("the dashboard stays the same until you would see a difference, and does not grow for ever", () => {
  const at = now => JSON.stringify(boardOf([seenAt("a", { at: now, used: LATER - 90000 })], "me", now));
  assert.equal(at(LATER), at(LATER + 20000));
  assert.notEqual(at(LATER), at(LATER + 40000));   // a minute more
  const many = Array.from({ length: BOARD_MAX + 3 }, (_, i) => seenAt("c" + i));
  assert.deepEqual([boardOf(many, "me", LATER).chats.length, boardOf(many, "me", LATER).more], [BOARD_MAX, 3]);
  assert.deepEqual(boardOf([], "me", LATER), { chats: [], more: 0 });
  const mine = boardOf([...many, seenAt("me", { quiet: LATER - 9 * MIN }, OVER)], "me", LATER);
  assert.deepEqual([mine.chats.length, mine.more, mine.chats.at(-1).isHere], [BOARD_MAX, 4, true], "you can always get at the mate who is here");
});

test("a look you change shows on every card of his at once, and makes nobody anew", () => {
  const saved = [mate("ma"), mate("mb")], look = { ...DEFAULT_APPEARANCE, name: "Pippa", hat: "cowboy" }, now = restyled(saved, "ma", look);
  assert.deepEqual(now, [{ ...saved[0], look }, saved[1]]);
  assert.deepEqual(restyled(saved, "gone", look), saved);
  assert.deepEqual(asSaved([card("a"), card("b"), card("c"), card("d", { mate: "" })], now).map(c => c.look.name), ["Pippa", ...new Array(3).fill(DEFAULT_APPEARANCE.name)]);
});

test("a card of a version that did not say since when he waits is still good", () => {
  const { waits, ...before } = cardOf({ mate: "a", look: DEFAULT_APPEARANCE, project: "shop", since: 0, scene }, NOW);
  assert.equal(waits, 0);
  assert.equal(readCard("a", before).waits, 0);
  assert.equal(readCard("a", { ...before, waits: "x" }).waits, 0);
  assert.equal(readCard("a", before).scene.wants, "");
});

test("a chat you closed Shellmate in is on the dashboard, and in no row", () => {
  const cards = [card("a"), card("b", { mate: "", isOut: true }, { needsYou: true }), card("me")], { cards: others, more, needing } = crowd(cards, "me", NOW);
  assert.deepEqual([ids(others), more, needing], [["a"], 0, 0]);
  assert.deepEqual(ids(boardOf(cards, "me", NOW).chats).sort(), ["a", "b", "me"]);
  assert.equal(card("c").isOut, false);   // as a card of an older version is read
});
