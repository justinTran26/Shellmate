import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE, PARTS, normalizeAppearance } from "../src/appearance.js";
import { TOOL_VARIANTS, VARIANTS } from "../src/direct.js";
import { ARM, GUYS, handAt } from "../src/guys.js";
import { PREVIEWS } from "../src/labels.js";
import { Pen } from "../src/pen.js";
import { HUE, THOUGHTS } from "../src/props.js";
import { FACE, PORTRAIT, SCREEN, createRenderer, drawFace, drawPortrait } from "../src/render.js";
import { SCENES } from "../src/scenes.js";
import { COLORS, COSTUMES, hatOn } from "../src/wardrobe.js";

const WHO = Object.keys(GUYS);
const POSES = PREVIEWS.map(p => p[0]);
const HATS = PARTS.find(p => p[0] === "hat")[2].map(c => c[0]);
/** A guy the way he comes. */
const own = (guy, extra = {}) => ({ ...DEFAULT_APPEARANCE, guy, color: GUYS[guy].color, eyes: GUYS[guy].eyes, ...extra });

/** Stands in for a canvas context: paints into a grid so tests can look at the picture. Anything off the screen is counted. */
function fakeContext({ W, H } = SCREEN) {
  const grid = new Array(W * H).fill("");
  return {
    grid, problems: new Set(), calls: 0, fillStyle: "",
    fillRect(x, y, w, h) {
      this.calls++;
      if (![x, y, w, h].every(Number.isInteger) || w < 1 || h < 1) this.problems.add(`bad rect ${x},${y},${w},${h}`);
      if (!/^#[0-9a-f]{6}$/.test(this.fillStyle)) this.problems.add(`bad colour ${this.fillStyle}`);
      if (x < 0 || y < 0 || x + w > W || y + h > H) this.problems.add(`off the screen at ${x},${y}`);
      for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) grid[j * W + i] = this.fillStyle;
    },
  };
}

/** Draw one moment of one pose; returns the context. */
function paint(pose, look = DEFAULT_APPEARANCE, { now = 5944, hatch = Infinity, since = 3000, mood = 1, energy = 1, babies, ...more } = {}) {
  const ctx = fakeContext(), [state, tool = "", variant = ""] = pose.split(":");
  createRenderer(ctx).draw(state, { tool, act: { variant, since }, babies: babies ?? (tool === "Agent" ? 1 : 0), hatch, mood, energy, ...more }, now, look);
  return ctx;
}
const picture = ctx => ctx.grid.join("");
const has = (ctx, colour) => ctx.grid.includes(colour);
const count = (ctx, colour) => ctx.grid.filter(c => c === colour).length;
const clean = (ctx, what) => assert.deepEqual([...ctx.problems], [], what);

test("every version the director can pick has a scene, and every scene can be picked", () => {
  for (const [state, variants] of Object.entries(VARIANTS)) {
    if (state === "egg") continue;   // drawn by the renderer itself
    const scenes = Object.keys(SCENES[state]).filter(name => state !== "idle" || name !== "still");   // for the builder only
    assert.deepEqual(scenes.sort(), [...variants].sort(), state);
  }
  for (const [tool, variants] of Object.entries(TOOL_VARIANTS)) assert.deepEqual(Object.keys(SCENES.working[tool]).sort(), [...variants].sort(), tool);
});

test("every pose draws cleanly and stays on the screen, for every guy in every hat", () => {
  for (const guy of WHO) for (const hat of HATS) for (const pose of POSES) for (const [since, now] of [[0, 1000], [450, 2250], [3000, 5944]]) {
    clean(paint(pose, own(guy, { hat }), { since, now, babies: 1 }), `${pose} ${guy} ${hat} ${since}`);
  }
});

test("nothing leaves the screen at any moment of a pose", () => {
  // The tallest hat and the widest one, through a dozen seconds of every pose.
  for (const guy of WHO) for (const pose of POSES) for (let since = 0; since <= 12000; since += 240) {
    clean(paint(pose, own(guy, { hat: since % 480 ? "tophat" : "cowboy" }), { since, now: 4000 + since * 1.37, babies: 2 }), `${pose} ${guy} since=${since}`);
  }
});

test("every colour, eyes and hat draws on every guy, and shows", () => {
  for (const guy of WHO) for (const [key, , choices] of PARTS) {
    const pictures = new Set(choices.map(([id]) => {
      const ctx = paint("idle::still", own(guy, { [key]: id }));
      clean(ctx, `${guy} ${key}=${id}`);
      return picture(ctx);
    }));
    assert.equal(pictures.size, choices.length, `${guy}: every ${key} looks different`);
  }
});

test("each pose looks different from every other, but what goes out through a connector looks like the command for it", () => {
  const twin = pose => pose.replace(/^working:Mcp:(?!plug$)/, "working:Bash:");
  for (const guy of WHO) {
    const seen = new Map();
    for (const pose of POSES) {
      const pic = picture(paint(pose, own(guy)));
      if (twin(pose) !== pose) { assert.equal(pic, picture(paint(twin(pose), own(guy))), pose); continue; }
      assert.ok(!seen.has(pic), `${pose} looks the same as ${seen.get(pic)} (${guy})`);
      seen.set(pic, pose);
    }
  }
});

test("drawing is a pure function of its inputs, whatever the clock says", () => {
  for (const pose of POSES) {
    assert.equal(picture(paint(pose)), picture(paint(pose)), pose);
    clean(paint(pose, DEFAULT_APPEARANCE, { now: -5000, since: 0 }), pose);
  }
});

test("a state or tool nobody has drawn yet still gets a picture", () => {
  for (const pose of ["working:SomethingNew:busy", "working:Bash:unheard-of", "sad::unheard-of", "idle::"]) clean(paint(pose), pose);
});

test("nothing is redrawn until the picture changes", () => {
  const ctx = fakeContext(), renderer = createRenderer(ctx);
  const draw = (now, look = DEFAULT_APPEARANCE) => { ctx.calls = 0; renderer.draw("idle", { act: { variant: "calm", since: 0 } }, now, look); return ctx.calls; };
  assert.ok(draw(1600) > 0);
  assert.equal(draw(1610), 0, "the same frame again");
  assert.ok(draw(1610, own("cat")) > 0, "another guy");
  assert.ok(draw(1700, own("cat")) > 0, "the next frame");
});

test("he stands in one place whatever he is doing", () => {
  const { W } = SCREEN;
  /** The leftmost column with anything of his in it. */
  const standsAt = ctx => { for (let x = 0; x < W; x++) for (let y = 0; y < 40; y++) if (ctx.grid[y * W + x] !== ctx.grid[0]) return x; return W; };
  for (const guy of ["robot", "dino"]) {
    const home = standsAt(paint("talking::aside", own(guy)));
    for (const pose of POSES.filter(p => /^(idle|talking|working|sad::wince)/.test(p) && !p.startsWith("working:Read"))) {
      assert.ok(Math.abs(standsAt(paint(pose, own(guy))) - home) <= 1, `${pose} moved the ${guy}`);
    }
  }
});

test("thinking is a bulb: off while the prompt sinks in, lit once he is working it out", () => {
  for (const since of [0, 400, 800, 1200, 2000]) {
    assert.ok(has(paint("idle::calm", DEFAULT_APPEARANCE, { since }), HUE.gold), "calm: lit");
    assert.ok(!has(paint("idle::pondering", DEFAULT_APPEARANCE, { since }), HUE.gold), "pondering: off");
  }
  const lit = Array.from({ length: 20 }, (_, i) => has(paint("idle::restless", DEFAULT_APPEARANCE, { since: i * 80 }), HUE.gold));
  assert.ok(lit.includes(true) && lit.includes(false), "restless: it flickers");
});

test("each guy thinks of something of his own, and has his own mug", () => {
  const white = guy => paint("idle::puzzling", own(guy, { color: "silver" }), { since: 2000 });
  for (const pose of ["thought", "mark"]) assert.equal(new Set(WHO.map(guy => JSON.stringify(GUYS[guy][pose]))).size, WHO.length, pose);
  for (const guy of WHO) assert.ok(Object.hasOwn(THOUGHTS, GUYS[guy].thought), guy);
  assert.ok(has(white("cat"), HUE.red) && !has(white("robot"), HUE.red), "yarn, and no yarn");
});

test("your turn is a flag: green with a tick when he finished, another colour when you stopped him", () => {
  for (const guy of WHO) {
    assert.ok(has(paint("idle::done", own(guy)), HUE.green), guy);
    assert.ok(!has(paint("idle::stopped", own(guy)), HUE.green), guy);
  }
});

test("a question at the end of a turn is a sign he holds up, and not the mark he waves when he cannot go on", () => {
  for (const guy of WHO) assert.ok(count(paint("waiting::question", own(guy)), HUE.orange) > 2 * count(paint("waiting::notice", own(guy)), HUE.orange), guy);
});

test("each kind of news has its colour: green for passed, red for failed", () => {
  for (const pose of ["party::cheer", "party::encore", "talking::report"]) assert.ok(has(paint(pose), HUE.green), pose);
  for (const pose of ["sad::wince", "sad::crushed"]) assert.ok(has(paint(pose), HUE.red), pose);
  assert.ok(count(paint("sad::crushed"), HUE.red) > count(paint("sad::wince"), HUE.red), "failed tests are a bigger deal than one failed call");
  assert.ok(count(paint("party::encore"), HUE.green) > 0 && picture(paint("party::encore")) !== picture(paint("party::cheer")));
});

test("props show how far the work has got", () => {
  const written = since => count(paint("working:Write:pencil", DEFAULT_APPEARANCE, { since }), HUE.dark);
  assert.ok(written(240) < written(1500) && written(1500) < written(3000), "a page fills up");
  const ticks = since => count(paint("working:Todo:checklist", DEFAULT_APPEARANCE, { since }), HUE.green);
  assert.ok(ticks(80) === 0 && ticks(1280) > 0 && ticks(2400) > ticks(1280), "a list is ticked off");
  const edit = since => paint("working:Edit:diff", DEFAULT_APPEARANCE, { since });
  assert.ok(has(edit(240), HUE.red) && !has(edit(240), HUE.green), "an edit starts out red");
  assert.ok(has(edit(1760), HUE.green), "and turns green");
  assert.ok(!has(paint("working:Mcp:plug", DEFAULT_APPEARANCE, { since: 80 }), HUE.green));
  assert.ok(!has(paint("working:Mcp:plug", DEFAULT_APPEARANCE, { since: 2080 }), HUE.red), "a plug that is in has no red light");
});

test("eyes that rest closed open when there is something to look at", () => {
  // With the same pose, closed eyes and block eyes only differ while he is not looking at anything.
  const same = pose => picture(paint(pose, own("cat", { eyes: "closed" }))) === picture(paint(pose, own("cat", { eyes: "blocks" })));
  assert.ok(!same("idle::still") && !same("talking::aside"));
  assert.ok(same("working:Read:code") && same("idle::calm") && same("waiting::notice"));
});

test("a helper shows beside him for as long as one is at work", () => {
  for (const guy of WHO) {
    const alone = picture(paint("idle::calm", own(guy), { babies: 0 })), helped = picture(paint("idle::calm", own(guy), { babies: 1 }));
    assert.notEqual(alone, helped, guy);
  }
  assert.notEqual(picture(paint("working:Agent:helper", undefined, { babies: 1 })), picture(paint("working:Agent:helper", undefined, { babies: 2 })), "two helpers");
});

test("the session shows in him: mood and energy", () => {
  assert.notEqual(picture(paint("idle::calm", undefined, { mood: 0.2 })), picture(paint("idle::calm")), "low mood");
  const tempo = energy => [5000, 5400, 5800, 6200, 6600].map(now => picture(paint("idle::calm", undefined, { energy, now }))).join("|");
  assert.notEqual(tempo(0.05), tempo(1), "low energy");
});

test("the egg shows whose it is, and hatching throws shell about, briefly", () => {
  assert.notEqual(picture(paint("egg::egg")), picture(paint("egg::egg", own("robot", { color: "coral" }))));
  assert.notEqual(picture(paint("egg::egg", undefined, { since: 0 })), picture(paint("egg::egg", undefined, { since: 3000 })), "the crack runs");
  const calm = picture(paint("idle::calm"));
  assert.notEqual(picture(paint("idle::calm", undefined, { hatch: 300 })), calm);
  assert.equal(picture(paint("idle::calm", undefined, { hatch: 5000 })), calm);
});

test("a new pose lands with a dip that settles", () => {
  const ctx = fakeContext(), renderer = createRenderer(ctx), dino = own("dino");
  const info = variant => ({ act: { variant, since: 0 } });
  renderer.draw("idle", info("calm"), 960, dino);
  renderer.draw("sad", info("crushed"), 1000, dino);
  const landing = picture(ctx);
  renderer.draw("sad", info("crushed"), 1200, dino);
  assert.notEqual(picture(ctx), landing);
});

test("the builder's small pictures draw cleanly and tell the choices apart", () => {
  for (const [draw, size, key] of [[drawPortrait, PORTRAIT, "guy"], [drawPortrait, PORTRAIT, "hat"], [drawFace, FACE, "eyes"]]) {
    const pictures = new Set(PARTS.find(p => p[0] === key)[2].map(([id]) => {
      const ctx = fakeContext(size);
      draw(ctx, normalizeAppearance({ ...DEFAULT_APPEARANCE, [key]: id }));
      if (draw === drawPortrait) clean(ctx, `${key}=${id}`);   // a face is cropped on purpose
      assert.ok(ctx.grid.every(Boolean));
      return picture(ctx);
    }));
    assert.equal(pictures.size, PARTS.find(p => p[0] === key)[2].length, key);
  }
});

test("whatever he wears, however full he is and whoever he looks at, he stays on the screen", () => {
  const ways = [...Object.keys(COSTUMES).map(wear => ({ wear })), { stuffed: true }, { stuffed: true, wear: "crown" }, { greet: 1 }, { greet: 0, stuffed: true }];
  for (const guy of WHO) for (const pose of POSES) for (const way of ways) for (const since of [0, 1040, 3000]) {
    clean(paint(pose, own(guy), { since, babies: 1, ...way }), `${pose} ${guy} ${JSON.stringify(way)} since=${since}`);
  }
});

test("a costume shows on everybody who has no hat; the one you gave him stays", () => {
  for (const guy of WHO) assert.equal(new Set(["", ...Object.keys(COSTUMES)].map(wear => picture(paint("idle::done", own(guy, { hat: "none" }), { wear })))).size, 4, guy);
  assert.deepEqual(["crown", "nightcap", "festive", "", "a hat of a later version"].map(wear => hatOn(own("cat", { hat: "cowboy" }), wear)), new Array(5).fill("cowboy"));
  assert.deepEqual(["crown", "nightcap", "festive", ""].map(wear => hatOn(own("cat", { hat: "none" }), wear)), ["crown", "nightcap", "festive", "none"]);
});

test("he looks stuffed whatever he is doing, and still like himself", () => {
  for (const guy of WHO) for (const pose of ["idle::calm", "working:Bash:run", "waiting::notice"]) {
    const [slim, round] = [false, true].map(stuffed => paint(pose, own(guy), { stuffed })), more = round.grid.filter(c => c !== round.grid[0]).length - slim.grid.filter(c => c !== slim.grid[0]).length;
    assert.ok(more > 5, `${guy} ${pose}: it shows`);
    assert.ok(more < 130, `${guy} ${pose}: a full belly, and not another shape`);
  }
});

test("he looks over to the others and back, and up at you when you point at him", () => {
  for (const guy of WHO) {
    const looks = [0, 2000, 4000].map(now => picture(paint("idle::done", own(guy, { eyes: "dots" }), { now, glance: true })));
    assert.notEqual(looks[0], looks[1], guy);
    const [down, up] = [0, 1].map(greet => picture(paint("working:Read:code", own(guy), { greet })));
    assert.notEqual(down, up, `${guy}: his hand`);
    assert.notEqual(down, picture(paint("working:Read:code", own(guy))), `${guy}: his eyes`);
  }
});

test("some hats know a trick: a hard hat builds, and there is a rabbit in a top hat", () => {
  for (const [pose, hat] of [["working:Bash:install", "hardhat"], ["party::cheer", "tophat"], ["party::encore", "tophat"]]) {
    const [plain, other, trick] = ["none", "cowboy", hat].map(one => paint(pose, own("robot", { hat: one })));
    // Below his hat and to his right, where the prop is: the same for every hat but that one.
    const prop = ctx => ctx.grid.filter((_, at) => at % SCREEN.W >= 52 && at >= 12 * SCREEN.W).join("");
    assert.equal(prop(plain), prop(other), pose);
    assert.notEqual(prop(plain), prop(trick), `${pose} in a ${hat}`);
  }
  for (const pose of ["party::cheer", "party::encore"]) assert.ok(has(paint(pose, own("robot", { hat: "tophat" })), HUE.green), "it still says that they passed");
  assert.notEqual(picture(paint("party::cheer", own("cat", { hat: "tophat" }))), picture(paint("party::encore", own("cat", { hat: "tophat" }))), "and one more rabbit the next time");
});

test("whatever he works with, his hand is on it, all the time", () => {
  const LETS_GO = ["commit", "download", "helper", "busy"];   // he goes back for the next one, or points
  const colours = { a: "#6aa3d8", b: "#f7a93c" };
  for (const guy of WHO) for (const [tool, variants] of Object.entries(SCENES.working)) for (const [variant, scene] of Object.entries(variants)) for (const hat of variant === "install" ? ["none", "hardhat"] : ["none"]) for (let i = 0; i < 100; i++) {
    const t = i * 80 / 1000, him = GUYS[guy], { pose, over, prop } = scene(t, { guy: him, babies: 1, glum: false, hat }), what = `${guy} ${tool}:${variant} at ${t.toFixed(2)}`;
    assert.ok(over ? pose.hold : pose.reach?.every(Number.isInteger), what);
    if (over || LETS_GO.includes(variant) || (variant === "install" && hat === "hardhat")) continue;
    // Where his hand really gets, his arm being short: some of it touches the thing.
    const [x, y] = handAt(him, [pose.reach[0] + him.nudge, pose.reach[1]]), p = new Pen(colours.a);
    let gap = Infinity;
    p.at(him.nudge, 0, () => prop(p, colours, t)); p.each((px, py) => { gap = Math.min(gap, Math.hypot(px - x, py - y)); });
    assert.ok(gap <= 3, `${what}: ${gap.toFixed(1)} pixels from his hand`);
  }
});

test("his arms are short, whoever he is and whatever he does", () => {
  const every = Object.entries(SCENES).flatMap(([state, set]) => (state === "working" ? Object.values(set).flatMap(Object.values) : Object.values(set)));
  for (const guy of WHO) {
    const him = GUYS[guy], look = { a: "#6aa3d8", b: him.accent, bare: true, eyes: { style: "blocks" }, time: 0 };
    const pixels = draw => { const p = new Pen(look.a), all = []; draw(p); p.each((x, y) => all.push([x, y])); return all; };
    const drawn = pose => pixels(p => him.draw(p, { ...look, pose: { head: [0, 0], glow: -1, ...pose } }));
    const body = drawn({ hold: true });   // with a book in front of him, he is drawn without arms
    const known = new Map(), fromHim = ([x, y]) => { const key = x * 100 + y; if (!known.has(key)) known.set(key, Math.min(...body.map(([bx, by]) => Math.hypot(x - bx, y - by)))); return known.get(key); };
    const sticksOut = all => Math.max(0, ...all.map(fromHim)), LONG = ARM + 3;   // and half his hand, with the line round it
    for (const pose of [{ up: true }, { wave: 0 }, { wave: 1 }, { far: 0 }, { far: 1 }]) assert.ok(sticksOut(drawn(pose)) <= LONG, `${guy} ${JSON.stringify(pose)}`);
    // And what he goes for, however far off it is.
    const places = new Set(every.flatMap(scene => Array.from({ length: 40 }, (_, i) => scene(i * 0.16, { guy: him, babies: 2, glum: false, hat: "hardhat" }).pose.reach)).filter(Boolean).map(([x, y]) => String(handAt(him, [x + him.nudge, y]))));
    for (const place of [...places, String(handAt(him, [60, 0])), String(handAt(him, [60, 30]))]) {
      const to = place.split(",").map(Number), [x, y] = him.shoulder;
      assert.ok(Math.hypot(to[0] - x, to[1] - y) <= ARM, `${guy}: a hand at ${place}`);
      assert.ok(sticksOut(pixels(p => him.arm(p, look.a, to, 0))) <= LONG, `${guy}: an arm to ${place}`);
    }
  }
});

test("his hand goes with the work: from one picture to the next it never jumps", () => {
  // Down the page and back, over to the box: a hand can be quick, but it does not disappear here and come up there.
  for (const guy of WHO) for (const [tool, variants] of Object.entries(SCENES.working)) for (const [variant, scene] of Object.entries(variants)) for (const hat of ["none", "hardhat"]) {
    const at = i => scene(i * 80 / 1000, { guy: GUYS[guy], babies: 1, glum: false, hat }).pose.reach;
    for (let i = 1; i < 90 && at(i); i++) assert.ok(Math.hypot(at(i)[0] - at(i - 1)[0], at(i)[1] - at(i - 1)[1]) <= 8, `${guy} ${tool}:${variant} ${hat} at ${i * 80} ms: ${at(i - 1)} to ${at(i)}`);
  }
});

test("his hand is in front of what it holds", () => {
  const { LEFT, TOP, W } = SCREEN;
  for (const guy of WHO) {
    const ctx = paint("idle::done", own(guy)), x = LEFT + 45 + GUYS[guy].nudge, at = y => ctx.grid[(TOP + y) * W + x];
    assert.equal(at(10), at(12), `${guy}: the pole`);
    assert.notEqual(at(21), at(10), `${guy}: his hand around it`);
  }
});

test("he keeps his colours when he is ill: his cheeks are red, and the rest is in the air", () => {
  for (const guy of WHO) {
    const look = own(guy), [well, ill] = ["sad::crushed", "sick::thermometer"].map(pose => paint(pose, look)), body = COLORS[look.color];
    if (has(well, body)) assert.ok(has(ill, body), guy);
    assert.notEqual(ill.grid[0], well.grid[0], guy);
  }
});

test("everybody cheers with both hands", () => {
  // What is there when his hands are up and not when they are down: something on either side of his face.
  for (const guy of WHO) {
    const him = GUYS[guy], look = { a: "#6aa3d8", b: him.accent, bare: true, eyes: { style: "blocks" }, time: 0 };
    const [down, up] = [false, true].map(isUp => { const p = new Pen(look.a), at = new Set(); him.draw(p, { ...look, pose: { head: [0, 0], up: isUp } }); p.each((x, y) => at.add(`${x},${y}`)); return at; });
    const raised = [...up].filter(key => !down.has(key)).map(key => key.split(",").map(Number)).filter(([, y]) => y < him.face[1] + 6).map(([x]) => x);
    assert.ok(raised.some(x => x < him.face[0] - 8), `${guy}: one hand`);
    assert.ok(raised.some(x => x > him.face[0] + 8), `${guy}: the other`);
  }
});

test("whoever reads, his book is on the floor and not under it, also when he looks up at you", () => {
  const lowest = ctx => Math.floor(ctx.grid.lastIndexOf(HUE.cover) / SCREEN.W);
  const books = WHO.map(guy => lowest(paint("working:Read:code", own(guy))));
  assert.ok(Math.max(...books) - Math.min(...books) <= 3, books.join(" "));
  // Whoever has to come up to see over it stays up.
  for (const guy of WHO) {
    const top = ctx => ctx.grid.findIndex(c => c !== ctx.grid[0]), row = ctx => Math.floor(top(ctx) / SCREEN.W);
    assert.ok(Math.abs(row(paint("working:Read:code", own(guy))) - row(paint("working:Read:code", own(guy), { greet: 0 }))) <= 1, guy);
  }
});

test("when he is down or asleep, his lights go down too", () => {
  const robot = "#9fe3d2", game = "#c3dba0";
  assert.ok(has(paint("idle::calm", own("robot")), robot) && !has(paint("sad::crushed", own("robot")), robot));
  assert.ok(has(paint("idle::calm", own("handheld")), game));
  for (const pose of ["sad::crushed", "asleep::nap"]) assert.ok(!has(paint(pose, own("handheld")), game), pose);
});

test("his helpers look like him: each kind is one of its own", () => {
  const helpers = WHO.map(guy => { const p = new Pen("#6aa3d8"), all = []; SCENES.swarming.buzz(0, { babies: 1, guy: GUYS[guy] }).prop(p, { a: "#6aa3d8", b: "#f7a93c" }); p.each((x, y, c) => all.push([x, y, c])); return all.sort().join("|"); });
  assert.equal(new Set(helpers).size, WHO.length);
});
