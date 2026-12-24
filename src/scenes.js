/**
 * What he does in each state: a pose for the guy (see guys.js) and one prop
 * (see props.js) that says what is going on. This is where an animation is
 * added or changed.
 *
 * House rules, so that what he is doing reads at a glance:
 * - One prop per scene, always in the same place.
 * - He is the one who does it. What moves, he moves: his hand is on it and goes with it. Nothing appears out of nowhere:
 *   it comes from somewhere, or out from behind him.
 * - His arms are short, and stay so (ARM in guys.js). What he uses is close to him; what has to go further he throws.
 * - He looks at what he is working on, and at you when he wants something.
 * - Nothing is random. A scene depends only on how long it has been going on.
 * - One that goes round ends where it began, to the pixel, after the time that stage.js says: a whole number of pictures,
 *   and those are 80 ms each.
 *
 * A scene is a function of (t, { guy, babies, glum, hat }), t in seconds since
 * the state began, that returns:
 *   pose    see guys.js
 *   prop    (pen, colours, time) => void, drawn after him, and before the hand that is on it
 *   rear    the same, for what is behind him
 *   over    true: the prop is in front of him, with his hands on it
 *   dy      how far off the ground he is (negative is up)
 *   dx      how far he has moved sideways
 *   hat     what he has on his head, where that is not what he came with
 *   sick, night   change the colours of the whole picture
 */
import { handAt } from "./guys.js";
import { PAPER, WHITE } from "./pen.js";
import {
  BRICKS, HUE, SIGNS, THOUGHTS, THOUGHT_S, board, brick, brickAt, bubble, bulb, cable, cake, clipboard, cross, curl, exclamation, flag, folder, gear, globe,
  launch, loopArrow, magicHat, magnifier, mug, okay, openBox, page, parcel, pencil, pieces, plane, plug, puff, pullSign, question, rainCloud, rocket, sheet,
  sipOf, suitcase, sweat, terminal, thermometer, thought, tick, trophy, wall, zed,
} from "./props.js";

const { abs, cos, floor, max, min, round, sin, PI } = Math;
/** How many times `every` seconds have gone by. (4.8 / 1.6 is a hair under 3: that hair is not to cost him a picture.) */
const steps = (t, every) => floor(t / every + 1e-6);
/** How far into a round of `every` seconds he is. */
const within = (t, every) => max(0, round((t - steps(t, every) * every) * 1e4) / 1e4);
/** The item of a list to show at time t, moving on every `every` seconds, for ever. */
const at = (list, t, every) => list[steps(t, every) % list.length];
/** 0 or 1, changing every `every` seconds. */
const beat = (t, every) => steps(t, every) % 2;
const clamp = (v, lo, hi) => max(lo, min(hi, v));
/** A path, and where on it he is at time u: `keys` are [when, x, y], or more numbers. He sets off slowly and arrives slowly, and is always on a whole pixel. */
function along(keys, u) {
  const next = keys.findIndex(key => key[0] > u);
  if (next < 1) return keys.at(next).slice(1);
  const [from, to] = [keys[next - 1], keys[next]], k = (u - from[0]) / (to[0] - from[0]), eased = k * k * (3 - 2 * k);
  return from.slice(1).map((v, i) => round(v + (to[i + 1] - v) * eased));
}
/** Back and forth, once every 0.64 seconds: how far through a wave his hand is. */
const swing = t => at([0, 0.5, 1, 0.5], t, 0.16);
/** Where his hand gets when he goes for something at (x, y), which may be further off than his arm is long. */
const hold = (guy, x, y) => { const [hx, hy] = handAt(guy, [x + guy.nudge, y]); return [hx - guy.nudge, hy]; };
/** Where he holds the pencil whose point is at (x, y). */
const grip = (guy, [x, y]) => hold(guy, x - 7, y + 7);
/** Behind his back, where he gets things and puts them away: the left end and the top of one that is out of sight there. */
const hidden = guy => [guy.face[0] - 5 - guy.nudge, guy.face[1] - 6];
/** His hand on the left side of something flat at (x, y); while that is behind him, beside his head. */
const carry = (guy, x, y) => [max(x + 1, guy.edge + 1 - guy.nudge), y + 7];

/* ---- thinking, the longer the further along; and your turn ---- */

/** He holds up a flag: it goes up, and then it waves. */
const flagging = (t, mouth, c, sign) => { const y = 3 + max(0, round(6 - t * 20)); return { pose: { mouth, reach: [45, y + 19] }, prop(p) { flag(p, y, t, c, sign); } }; };

const idle = {
  still: () => ({ pose: {} }),   // no prop: for showing off his looks
  // The prompt is still sinking in: the bulb is off, and dots count up under it.
  pondering: t => ({
    pose: { look: [1, -1], mouth: "flat" },
    prop(p) { bulb(p, false); for (let i = 0; i < 3; i++) p.box(47 + i * 4, 25, 2, 2, steps(t, 0.36) % 4 > i ? p.ink : HUE.text); },
  }),
  calm: (t, { glum }) => ({ pose: { look: [1, -1], mouth: glum ? "flat" : "smile" }, prop(p) { bulb(p, true, !beat(t, 0.72)); } }),
  // Stuck on something hard: it flickers.
  restless: t => { const on = at("1101001011", t, 0.16) === "1"; return { pose: { look: [1, -1], head: [at([0, 0, 1, 1, 0, 0, -1, -1], t, 0.4), 0], mouth: "flat" }, prop(p) { bulb(p, on); } }; },
  // Working it out: in his mind he turns over something of his own.
  puzzling: (t, { guy }) => ({ pose: { look: [1, -1], mouth: "flat" }, prop(p, { b }) { thought(p); THOUGHTS[guy.thought](p, within(t, THOUGHT_S), b); } }),
  // This will take a while: he has made himself something hot, and now and then he takes a sip.
  patient: (t, { guy }) => {
    const u = within(t, 6), sip = sipOf(guy), [dx, dy] = along([[3.52, 0, 0], [4.08, ...sip], [5.2, ...sip], [5.76, 0, 0]], u), sips = u >= 4 && u < 5.28;
    return { pose: { mood: sips ? "shut" : undefined, head: [sips ? 1 : 0, 0], look: [1, dx ? 1 : -1], mouth: "smile", reach: [45 + dx, 25 + dy] }, prop(p, { b }) { p.at(dx, dy, () => mug(p, b, guy.mark, t, sips)); } };
  },
  // His turn is over: done, or stopped by you.
  done: (t, { glum }) => flagging(t, glum ? "flat" : "smile", HUE.green, SIGNS.tick),
  stopped: t => flagging(t, "flat", HUE.blue, SIGNS.pause),
  // You said no. Fair enough: two nods.
  nod: t => { const down = t < 1.2 ? at([0, 0, 1, 2, 2, 2, 1], within(t, 0.6), 0.08) : 0; return { pose: { mood: down > 1 ? "shut" : undefined, awake: true, mouth: "smile", head: [0, down] }, prop: okay }; },
  // Room was made in the context: he lets go of his breath.
  relieved: t => { const u = within(t, 1.6) / 1.6; return { pose: { mood: "shut", mouth: u < 0.6 ? "open" : "smile", head: [0, u < 0.6 ? 1 : 0] }, prop(p) { puff(p, u); } }; },
  birthday: t => ({ pose: { mood: "happy", mouth: beat(t, 1) ? "smile" : "open", head: [0, -beat(t, 1)] }, prop(p) { cake(p, beat(t, 0.5)); } }),
  goodbye: t => ({ pose: { mood: "happy", mouth: "smile", wave: swing(t), glow: 1 }, prop: suitcase }),
};

/* ---- talking ---- */

/** Lines of text appearing in a bubble, one after another. */
const say = (p, widths, n) => { for (const [i, w] of widths.entries()) { p.box(47, 7 + i * 4, clamp(n, 0, w), 1, HUE.dark); n -= w; } };
const speaking = (t, glum) => (beat(t, 0.16) ? "open" : glum ? "flat" : "smile");
/** He tells it with his hand as well. */
const telling = t => [44, 23 - at([0, 1, 2, 2, 1, 0, 0, 1, 1, 0], t, 0.32)];

const talking = {
  aside: (t, { glum }) => ({ pose: { mouth: speaking(t, glum), reach: telling(t) }, prop(p) { bubble(p, 17, 11); say(p, [9, 6], t * 12); } }),
  explain: (t, { glum }) => {
    const u = within(t, 3.2), lines = at([[12, 9, 6], [10, 12, 8], [12, 7, 11]], t, 3.2);
    return { pose: { mouth: speaking(t, glum), reach: telling(t) }, prop(p) { bubble(p, 20, 16); say(p, lines, u * 14); } };
  },
  report: t => ({ pose: { mood: "happy", mouth: t < 1.6 ? speaking(t) : "smile", reach: telling(min(t, 1.6)) }, prop(p) { bubble(p, 20, 16); say(p, [12, 9], t * 16); if (t > 1.3) tick(p, 54, 17, 2); } }),
};

/* ---- working, by tool family (see toolFamily in rules.js) ---- */

/** How the lens goes over a page: along a line, down to the next, and back. */
const LENS_PATH = [[0, 50, 12], [0.8, 54, 12], [1.12, 54, 15], [1.92, 50, 15], [2.24, 50, 18], [3.04, 54, 18], [4, 50, 12]];

/** A magnifying glass held over whatever `under` draws. */
function looking(guy, [x, y], under) {
  const reach = hold(guy, x - 8, y + 8);
  return { pose: { look: [1, y > 14 ? 1 : 0], mouth: "flat", reach }, prop(p) { under(p); magnifier(p, [x, y], reach); } };
}

/** He turns a page over, from the bottom up, in 0.4 seconds: how far up that has got after `u` of them. What is below is the next page. */
const turned = u => (u < 0 ? Infinity : 28 - steps(u, 0.08) * 5);

/** Writing, line after line, a pixel every PIXEL_S seconds. `done`: how much there is of each line. `tip`: where his pencil is; it stops at the end of the last. */
const BACK_S = 0.24, PIXEL_S = 0.16;
function writing(u, widths, top, gap) {
  const done = widths.map(() => 0), x = 48;
  for (const [i, w] of widths.entries()) {
    const y = top + i * gap;
    if (u < w * PIXEL_S) { done[i] = steps(u, PIXEL_S); return { done, tip: [x + done[i], y - done[i] % 2] }; }
    u -= w * PIXEL_S; done[i] = w;
    if (i === widths.length - 1) return { done, tip: [x + w, y] };
    if (u < BACK_S) return { done, tip: along([[0, x + w, y], [BACK_S, x, y + gap]], u) };
    u -= BACK_S;
  }
}

/** An open book. What is printed in it says what kind of file it is. */
const PRINT = {
  docs(p, x, y) { for (const [i, w] of [[1, 8], [3, 6], [5, 7]]) { p.box(x - 10, y + i, w, 1, HUE.text); p.box(x + 3, y + i, w, 1, HUE.text); } },
  code(p, x, y) {
    const line = (dx, i, w, c) => p.box(x + dx, y + i, w, 1, c);
    line(-10, 1, 6, HUE.purple); line(-8, 3, 6, HUE.mint); line(-8, 5, 4, HUE.gold);
    line(3, 1, 7, HUE.mint); line(5, 3, 5, HUE.gold); line(3, 5, 4, HUE.purple);
  },
  data(p, x, y) {
    for (const left of [x - 10, x + 2]) {
      p.box(left, y, 9, 2, HUE.blue);
      for (const i of [3, 5]) for (const c of [0, 3, 6]) p.box(left + c, y + i, 2, 1, HUE.dark);
    }
  },
};
const reading = kind => (t, { guy }) => {
  const u = within(t, 4);
  return {
    over: true,
    pose: { hold: true, head: [0, -(guy.lift || 0)], look: [at([-1, -1, 0, 1, 1, -1, 0, 1], u, 0.42), 1], mouth: "flat" },
    prop(p) {
      const [x, y] = guy.book, paper = kind === "code" ? HUE.screen : PAPER;
      p.layer(() => p.round(x - 12, y, 25, 10, 1, HUE.cover, true));
      p.layer(() => { p.box(x - 11, y - 1, 11, 9, paper); p.box(x + 1, y - 1, 11, 9, paper); p.box(x, y, 1, 8, kind === "code" ? "#1d2436" : "#dcccae"); if (kind === "code") { p.box(x - 11, y - 1, 11, 1, HUE.dark); p.box(x + 1, y - 1, 11, 1, HUE.dark); } });   // a dark page has a lighter edge, to show against a dark guy
      PRINT[kind](p, x, y);
      if (u > 3.4) {   // the page turns
        const w = [10, 7, 3, -3, -7, -10][min(5, steps(u - 3.4, 0.1))];
        p.layer(() => p.poly([[x, y + 8], [x, y - 1], [x + w, y - 5], [x + w, y + 4]], kind === "code" ? HUE.dark : WHITE));
      }
    },
  };
};

/** A terminal, and his hand on the keys: down on one, up, down on the next. */
const typing = (t, screen) => {
  const step = steps(t, 0.16) % 4;
  return { pose: { look: [1, 0], mouth: "flat", reach: [[44, 26], [44, 24], [46, 26], [46, 24]][step] }, prop(p) { terminal(p, [0, -1, 1, -1][step]); screen(p); } };
};

/** A branch that leaves the main line and comes back. */
const branch = (p, t) => {
  const path = [[46, 19], [49, 13], [56, 13], [59, 19]], u = min(2.99, within(t, 3.2) * 1.3), leg = floor(u), f = u - leg;
  p.box(45, 19, 16, 1, HUE.dim);
  for (let i = 0; i < 3; i++) p.line(path[i], path[i + 1], 1, HUE.purple);
  for (const [x, y] of path) p.box(x - 1, y - 1, 3, 3, WHITE);
  p.box(path[leg][0] + (path[leg + 1][0] - path[leg][0]) * f - 1, path[leg][1] + (path[leg + 1][1] - path[leg][1]) * f - 1, 3, 3, HUE.orange);
};

/** An install, for one who came with a hard hat: he builds it himself, brick by brick, and gets each from behind him. */
const BRICK_S = 0.8, LAID_S = 0.48;
const building = (t, guy) => {
  const n = steps(within(t, 6.4), BRICK_S), u = within(t, BRICK_S), [x, y] = brickAt(n), from = [guy.edge - 9 - guy.nudge, 23], beside = guy.edge - guy.nudge, isLast = n >= BRICKS;
  const [bx, level] = isLast ? brickAt(BRICKS - 1) : along([[0, ...from], [LAID_S, x, y]], u), by = level - (isLast || u >= LAID_S ? 0 : round(sin(u / LAID_S * PI) * 3));   // over what lies there already
  // Once it lies there his hand goes back for the next. After the last it stays for a moment, and then the wall goes down to make room for another.
  const [hx, hy] = isLast ? along([[0, bx, by - 2], [0.72, beside, 23]], u) : n === BRICKS - 1 ? [bx, by - 2] : along([[LAID_S, bx, by - 2], [BRICK_S, beside, 23]], u);
  return {
    pose: { look: [1, y > 22 ? 1 : 0], mouth: "smile", reach: [max(hx, beside), hy] },
    rear(p) { if (!isLast && u < LAID_S) brick(p, n, bx, by); },
    prop(p) { wall(p, n + (!isLast && u >= LAID_S ? 1 : 0), isLast ? 3 * steps(max(0, u - 0.4), 0.08) : 0); },
  };
};

/** Something is about to go out of the door. What it ends in is the party for it: the box is shut, the rocket flies, the page has become a paper plane. */
const shipping = {
  // A commit: he packs, sheet after sheet, and gets each from behind him.
  commit: (t, { guy }) => {
    const u = within(t, 1.6), [hx, hy] = hidden(guy), [x, y] = along([[0, hx, hy], [0.56, 49, 7], [0.64, 49, 7], [0.96, 49, 16]], u);
    const hand = u < 0.88 ? carry(guy, x, min(y, 10)) : along([[0.88, 50, 17], [1.52, ...carry(guy, hx, hy)]], u);
    return { pose: { look: [1, y > 9 ? 1 : 0], mouth: "smile", reach: hand }, rear(p) { if (u < 0.96) sheet(p, x, y, 11, 9); }, prop(p) { openBox(p, u < 0.96 ? x : -99, y); } };
  },
  // A push, or a release: he has his hand on the button, and any moment now it goes.
  push: t => {
    const u = within(t, 1.6), isDown = u >= 0.4 && u < 1.2;
    return { pose: { look: [1, isDown ? 0 : 1], mouth: isDown ? "open" : "smile", reach: [43, isDown ? 23 : 21], glow: 1 }, prop(p) { launch(p, isDown ? beat(t, 0.08) : 0, max(0, sin((u - 0.3) / 1.2 * PI)), isDown); } };
  },
  // A pull request: he writes down what it is for, two lines of it, and looks it over.
  pr: (t, { guy }) => {
    const u = within(t, 2.8), { done, tip: end } = writing(u, [7, 5], 21, 3), edge = turned(u - 2.4), tip = u < 2.32 ? end : along([[2.32, ...end], [2.79, 48, 21]], u), hand = grip(guy, tip);
    return { pose: { look: [1, 1], mouth: u >= 2.16 ? "smile" : "flat", reach: hand }, prop(p) {
      page(p); pullSign(p, 47, 9);
      for (const [i, w] of done.entries()) if (21 + i * 3 < edge) p.box(48, 21 + i * 3, w, 1, HUE.text);
      curl(p, edge);
      pencil(p, tip, hand);
    } };
  },
  // A merge: two pieces that belong together, and he puts the one to the other.
  merge: t => {
    const u = within(t, 2), [gap] = along([[0.32, 4], [0.64, 0], [1.52, 0], [1.92, 4]], u);
    return { pose: { look: [1, 0], mouth: gap ? "flat" : "smile", reach: [45 - gap, 17] }, prop(p) {
      pieces(p, gap);
      if (u >= 0.64 && u < 1.2) for (const [x, y] of [[53, 4], [48, 5], [59, 5]]) p.box(x, y - beat(u, 0.16), 1, 2, HUE.amber);
    } };
  },
};

const working = {
  Read: { code: reading("code"), docs: reading("docs"), data: reading("data") },
  // A new page filling up with words. When it is full he turns it over.
  Write: { pencil: (t, { guy }) => {
    const full = [7, 5, 7, 4], u = within(t, 4.8), { done, tip: end } = writing(u, full, 12, 4), edge = turned(u - 4.4), tip = u < 4.4 ? end : along([[4.4, ...end], [4.79, 48, 12]], u), hand = grip(guy, tip);
    return { pose: { look: [1, tip[1] > 17 ? 1 : 0], mouth: u >= 4.4 ? "smile" : undefined, reach: hand }, prop(p) {
      page(p);
      for (const [i, w] of done.entries()) if (12 + i * 4 < edge) p.box(48, 12 + i * 4, w, 1, HUE.dark);
      curl(p, edge);
      pencil(p, tip, hand);
    } };
  } },
  // A page that is already written: one line after another turns from red to green under the pencil.
  Edit: { diff: (t, { guy }) => {
    const EACH = 1.52, widths = [7, 5, 7, 6], u = within(t, 6.72), row = min(3, steps(u, EACH)), into = u - row * EACH, y = 12 + row * 4;
    const n = clamp(steps(into - 0.4, PIXEL_S), 0, widths[row]), edge = turned(u - 6.32), busy = n < widths[row] ? n % 2 : 0;
    const from = row ? [48 + widths[row - 1], y - 4] : [48, 12];
    const tip = u > 6.08 ? along([[6.08, 48 + widths[3], 24], [6.71, 48, 12]], u) : n ? [48 + n, y - busy] : along([[0, ...from], [0.36, 48, y]], into);
    const hand = grip(guy, tip);
    return { pose: { look: [1, tip[1] > 17 ? 1 : 0], mouth: u > 6.08 ? "smile" : undefined, reach: hand }, prop(p) {
      page(p);
      widths.forEach((w, i) => {
        const top = 11 + i * 4, isNext = top >= edge, now = i === row && n < w && !isNext;
        p.box(48, top, w, 2, now && into > 0.16 ? HUE.red : HUE.text);
        if (!isNext && i <= row) p.box(48, top, i < row ? w : n, 2, HUE.green);
      });
      curl(p, edge);
      pencil(p, tip, hand);
    } };
  } },
  Bash: {
    run: t => typing(t, p => {
      const u = within(t, 3.84), n = min(9, floor(u * 7));
      p.put(45, 11, HUE.mint); p.put(46, 12, HUE.mint); p.put(45, 13, HUE.mint);   // the prompt
      p.box(48, 12, n, 1, WHITE);
      if (n < 9 && beat(u, 0.2)) p.box(49 + n, 11, 1, 3, WHITE);
      [[1.7, 12], [2.1, 8], [2.5, 14]].forEach(([from, w], i) => { if (u > from) p.box(45, 16 + i * 3, w, 1, i === 2 ? HUE.mint : HUE.dim); });
    }),
    // Checks being ticked off.
    test: t => typing(t, p => {
      const n = steps(within(t, 3.84), 0.96);
      for (let i = 0; i < 3; i++) {
        const y = 11 + i * 5;
        if (i < n) p.art(["....X", "X..X.", ".XX.."], 45, y - 1, HUE.mint);
        else if (i > n || beat(t, 0.24)) p.box(46, y, 2, 2, i > n ? HUE.dim : HUE.gold);
        p.box(52, y, [8, 6, 8][i], 1, i < n ? HUE.mint : HUE.dim);
      }
    }),
    git: t => typing(t, p => branch(p, t)),
    // A push, on a Friday afternoon: he keeps glancing at you, and sweats.
    friday: (t, { guy }) => {
      const scene = typing(t, p => branch(p, t)), [x, y] = guy.face;
      return { pose: { ...scene.pose, look: beat(t, 0.8) ? [0, 0] : [1, 0], awake: true, mouth: "sad" }, prop(p) { scene.prop(p); sweat(p, x - 15 - guy.nudge, y - 9 + round(within(t, 1.6) / 1.6 * 9)); } };
    },
    // Something coming down, and a bar filling up.
    install: (t, { hat, guy }) => hat === "hardhat" ? building(t, guy) : typing(t, p => {
      const y = 10 + at([0, 1, 2, 1], t, 0.16);
      p.box(52, y, 3, 3, HUE.mint); p.art(["XXXXXXX", ".XXXXX.", "..XXX..", "...X..."], 50, y + 3, HUE.mint);
      p.box(46, 20, 14, 3, HUE.dim); p.box(47, 21, floor(within(t, 3.2) / 3.2 * 13), 1, WHITE);
    }),
    ...shipping,
  },
  // Looking for words in a file.
  Grep: { magnifier: (t, { guy }) => looking(guy, along(LENS_PATH, within(t, 4)), p => {
    page(p);
    [6, 9, 7, 9, 5].forEach((w, i) => p.box(48, 12 + i * 3, w, 1, HUE.text));
  }) },
  // Looking for files: he pulls one after another out of the folder, has a look, and puts it back.
  Glob: { folders: t => {
    const u = within(t, 1.6), [out] = along([[0, 2], [0.48, 9], [0.96, 9], [1.44, 2]], u);
    return { pose: { look: [1, out > 5 ? 0 : 1], mouth: "flat", reach: [45, 23 - out] }, prop(p) { folder(p, out, at([HUE.blue, HUE.green, HUE.red], t, 1.6)); } };
  } },
  WebSearch: { globe: (t, { guy }) => looking(guy, along([[0, 50, 16], [0.8, 53, 13], [1.6, 55, 16], [2.4, 52, 18], [3.2, 50, 16]], within(t, 3.2)), p => globe(p, 52, 15, 9, t / 3.2)) },
  // A page off the web: he pulls it out of the globe, and puts it away behind him.
  WebFetch: { download: (t, { guy }) => {
    const u = within(t, 3.2), [hx, hy] = hidden(guy), [x, y] = along([[0.24, 47, 6], [1.12, 47, 16], [1.52, 47, 16], [2.24, hx, hy]], u);
    const hand = u < 2.24 ? carry(guy, x, y + 3) : along([[2.24, ...carry(guy, hx, hy + 3)], [3.12, ...carry(guy, 47, 9)]], u);
    return {
      pose: { look: [1, u > 0.6 && u < 1.6 ? 1 : 0], mouth: u > 1 && u < 2.4 ? "smile" : "flat", reach: hand },
      rear(p) { if (u < 2.24) sheet(p, x, y, 11, 12, true); },
      prop(p) { globe(p, 52, 9, 7, t / 3.2); },
    };
  } },
  // Off you go: helpers hop out to his side, and he shows them where.
  Agent: { helper: (t, { guy, babies }) => ({
    pose: { look: [1, 0], mouth: "smile", reach: directing(t, 1) },
    prop(p, { a, b }) {
      for (let i = 0; i < clamp(babies, 1, 2); i++) {
        const u = t - i * 1.1;
        if (u >= 0) helper(p, guy, round(min(i ? 49 : 58, 41 + u * 12)), u < 1.5 ? -round(abs(sin(u * 7)) * 3) : -beat(t, 0.5), a, b);
      }
    },
  }) },
  // He ticks them off, one by one, and turns the page.
  Todo: { checklist: (t, { guy }) => {
    const u = within(t, 4), edge = turned(u - 3.6), rows = [10, 15, 20], EACH = 0.96, i = min(2, steps(u, EACH)), into = u - i * EACH;
    const stroke = y => [[0.32, 47, y + 1], [0.4, 49, y + 3], [0.72, 52, y - 1]];   // down, and up to the right
    const tip = u > 2.72 ? along([[2.72, 52, 19], [3.12, 55, 19], [3.99, 47, 11]], u) : along([[0, ...(i ? [52, rows[i - 1] - 1] : [47, 11])], ...stroke(rows[i])], into), hand = grip(guy, tip);
    return { pose: { look: [1, tip[1] > 16 ? 1 : 0], mouth: u > 2.6 ? "smile" : "flat", reach: hand }, prop(p) {
      clipboard(p);
      for (const [k, y] of rows.entries()) {
        p.box(47, y, 4, 4, HUE.text); p.box(48, y + 1, 2, 2, PAPER); p.box(53, y + 1, [6, 4, 5][k], 1, HUE.dark);
        const n = y >= edge ? 0 : k < i ? 6 : k === i ? clamp(floor((into - 0.32) / 0.4 * 6), 0, 6) : 0;   // how much of the tick is there, from the left
        if (n > 0) p.art([".....X", "....XX", "X..XX.", "XXXX..", ".XX..."].map(line => line.slice(0, n)), 47, y - 1, HUE.green);
      }
      curl(p, edge, 46, 14);
      pencil(p, tip, hand);
    } };
  } },
  // A connector: he pushes the plug in, the light goes green, and what he asked for comes to him through the cable.
  Mcp: { plug: (t, { guy }) => {
    const [dx] = along([[0.24, -4], [0.72, -2], [0.88, -2], [1.04, 0]], t), isIn = t >= 1.04, end = 21 - guy.nudge;
    return {
      pose: { look: [1, 0], mouth: isIn ? "smile" : "flat", reach: [44 + dx, 18] },
      rear(p) { cable(p, dx, end, t < 1.68 ? -1 : within(t - 1.68, 2) / 2); },
      prop(p) { plug(p, dx, !isIn ? HUE.red : beat(t - 1.68, 0.5) ? HUE.mint : HUE.green); },
    };
  }, ...shipping },
  // Something else. It is work, and he keeps the wheel turning: he pulls a tooth down, and reaches up for the next.
  Other: { busy: t => {
    const u = within(t, 1.6), SPEED = 2 * PI / 4 / 1.6, half = SPEED * 0.4, angle = PI + half - SPEED * u;   // two teeth of the eight go by each time
    const rim = a => [round(52 + cos(a) * 9), round(18 + sin(a) * 9)];
    return { pose: { look: [1, 0], mouth: "flat", reach: u < 0.8 ? rim(angle) : along([[0.8, ...rim(PI - half)], [1.2, 41, 18], [1.6, ...rim(PI + half)]], u) }, prop(p) { gear(p, 53, 18, -SPEED * t); } };
  } },
};

/** His hand while he tells his helpers where to go: a pixel down and up again. */
const directing = (t, every) => [45, 20 + beat(t, every)];

/** A helper: a small one of him, x is its middle and `hop` how far off the ground (negative is up). */
export function helper(p, guy, x, hop, a, b) {
  const y = 27 + hop;
  p.layer(() => { guy.mini(p, x, y, a, b); p.oval(x, y, 3.6, 3.6, a, true); });
  const eyes = guy.miniFace ? guy.miniFace(p, x, y, a, b) : p.ink;
  p.box(x - 1, y - 1, 1, 2, eyes); p.box(x + 1, y - 1, 1, 2, eyes);
}

/* ---- his turn is over, and his helpers are still at it ---- */

/** They hop one after the other: a wave that goes round every SWARM_S seconds. */
const SWARM_S = 1.2;
const hop = (t, i, n) => { const u = within(t + SWARM_S - i * SWARM_S / n, SWARM_S); return u < 0.5 ? -round(sin(u / 0.5 * PI) * 3) : 0; };
/** `spots`: where each one stands, as [x, how far up]. Those at the back are named first, so that the front ones are drawn over them. */
const swarm = spots => (t, { guy }) => ({
  pose: { look: [1, 0], mouth: "smile", reach: directing(t, SWARM_S / 2) },
  prop(p, { a, b }) { spots.forEach(([x, up], i) => helper(p, guy, x, hop(t, i, spots.length) - up, a, b)); },
});
const swarming = {
  // One or two of them. (How many there are is not drawn beyond that: the words say it.)
  buzz: (t, info) => swarm(info.babies === 1 ? [[54, 0]] : [[49, 0], [59, 0]])(t, info),
  // A huddle of three, one behind the other two: side by side they would not fit beside him.
  hive: swarm([[54, 7], [49, 0], [59, 0]]),
};

/* ---- waiting for you ---- */

const waiting = {
  notice: t => ({ pose: { awake: true, mouth: "open", wave: min(1, t * 4), glow: 1 }, prop(p) { question(p); } }),
  // At the end of a turn. It can wait, so he holds up a sign and does not go on about it.
  question: t => { const y = 4 + max(0, round(8 - t * 26)); return { pose: { awake: true, mouth: "smile", reach: [44, y + 14], glow: 1 }, prop(p) { board(p, y); } }; },
  wave: t => { const u = within(t, 2.4), w = u < 1.28 ? swing(u) : 0; return { pose: { awake: true, head: [0, -round(w)], mouth: "open", wave: w, glow: 1 }, prop(p) { question(p, 48, 4 - round(w)); } }; },
  impatient: t => { const w = swing(t), up = round(w); return { dy: -up, pose: { awake: true, mouth: "open", wave: w, glow: 1 }, prop(p) { exclamation(p, 48, 4 - up); exclamation(p, 56, 4 - up); } }; },
};

/* ---- something failed ---- */

const sad = {
  // One call failed: a small cross drops in, and he flinches.
  wince: t => ({ pose: { mood: "sad", mouth: "flat", head: [t > 0.12 && t < 0.4 ? -1 : 0, 1] }, prop(p) { cross(p, 52, 13 - max(0, round(6 - t * 30)), 3, 3); } }),
  // The tests failed: a big one, and it shakes him.
  crushed: t => ({ pose: { mood: "sad", mouth: "sad", head: [t < 0.5 ? beat(t, 0.1) * 2 - 1 : 0, 2], glow: -1 }, prop(p) { cross(p, 52 + (t < 0.5 ? beat(t, 0.1) : 0), 13, 5); } }),
  // Failure after failure: it rains on him.
  raincloud: (t, { guy }) => ({ pose: { mood: "sad", mouth: "sad", head: [0, 2], glow: -1 }, prop(p) { p.at(guy.face[0] - 20 - guy.nudge, 0, () => rainCloud(p, t)); } }),
};

/** Going in circles. His eyes go round with it. */
const ROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const dizzy = {
  woozy: t => ({ pose: { look: at(ROUND, t, 0.24), mouth: "flat" }, prop(p) { loopArrow(p, 52, 14, 7, t / 1.92 * 2 * PI, HUE.orange); } }),
  spinning: t => ({ dx: at([0, 1, 1, 0, -1, -1], t, 0.16), pose: { look: at(ROUND, t, 0.12), mouth: "open", glow: -1 }, prop(p) { loopArrow(p, 52, 14, 7, t / 0.96 * 2 * PI, HUE.red); } }),
};

/** An API error is a fever: his cheeks are red, and he looks what it says on the thermometer. */
const sick = {
  thermometer: t => ({ sick: true, pose: { mood: "sad", flushed: true, mouth: "flat", head: [0, 1], reach: [45, 18], glow: -1 }, prop(p) { thermometer(p, min(0.7, t * 0.5)); } }),
  // And another: it goes all the way up, and rattles.
  fever: t => ({ sick: true, pose: { mood: "sad", flushed: true, mouth: "sad", head: [within(t, 1.6) < 0.48 ? beat(t, 0.08) : 0, 2], reach: [45 + beat(t, 0.16), 18], glow: -1 }, prop(p) {
    thermometer(p, 1, beat(t, 0.16));
    for (const [x, y] of [[56, 3], [57, 7], [56, 11]]) p.box(x, y + beat(t, 0.4), 2, 1, HUE.red);
  } }),
};

/* ---- something went right ---- */

const JUMP = { happy: { mood: "happy", mouth: "open", up: true, glow: 1 } };
/** Three jumps, then a breather. */
const jumps = (t, high) => (within(t, 2.4) < 1.5 ? -round(abs(sin(within(t, 2.4) / 0.5 * PI)) * high) : 0);
/** For one who came with a top hat: he takes it off, and out of it comes a rabbit, or two. */
const magic = (t, xs) => { const u = within(t, 2.4); return { hat: "none", pose: JUMP.happy, prop(p) { magicHat(p, xs, round(clamp(min(u / 0.3, (2.4 - u) / 0.2), 0, 1) * 15) - (u > 0.4 && u < 2 ? beat(u, 0.2) : 0)); tick(p, 52, 26, 2); } }; };
const party = {
  cheer: (t, { hat }) => hat === "tophat" ? magic(t, [53]) : { dy: jumps(t, 4), pose: JUMP.happy, prop(p) { tick(p, 50, 18); } },
  encore: (t, { hat }) => hat === "tophat" ? magic(t, [49, 58]) : { dy: jumps(t, 4), pose: JUMP.happy, prop(p) { tick(p, 49, 14 + hop(t, 0, 2), 3); tick(p, 55, 25 + hop(t, 1, 2), 3); } },
  // A commit: the box is shut, and it hops along with him.
  committed: t => ({ dy: jumps(t, 4), pose: JUMP.happy, prop(p) { p.at(0, round(jumps(t + 2.32, 4) / 2), () => { parcel(p); tick(p, 53, 23, 2); }); } }),
  // A pull request: off to whoever reads it, with a trail behind it.
  opened: t => ({ dy: jumps(t, 4), pose: JUMP.happy, prop(p) {
    for (const [i, [x, y]] of [[43, 24], [46, 22], [49, 19]].entries()) if ((steps(t, 0.2) + i) % 3) p.box(x, y, 2, 1, WHITE);
    plane(p, 62, 7 + at([0, -1, -2, -2, -1, 0, 1, 1], t, 0.3));
  } }),
  // A push, a merge or a release: off it goes.
  shipped: t => ({ dy: jumps(t, 4), pose: JUMP.happy, prop(p) { rocket(p, t); } }),
  victory: t => ({ dy: jumps(t, 3), pose: JUMP.happy, prop(p) { trophy(p); if (beat(t, 0.4)) { p.box(61, 1, 1, 3, WHITE); p.box(60, 2, 3, 1, WHITE); } } }),
};

/* ---- asleep ---- */

const snore = (p, t, sizes, c) => sizes.forEach(([x, y, n], i) => { if (within(t, 4) > 0.5 + i * 0.7) zed(p, x, y + beat(t + i * 0.5, 0.5), n, c); });
const SNORES = [[43, 15, 4], [48, 8, 5], [54, 0, 6]];
const asleep = {
  nap: t => ({ pose: { mood: "shut", asleep: true, mouth: "flat", head: [0, at([0, 0, 1, 1, 2, 2, 2, 0], t, 0.5)] }, prop(p) { snore(p, t, SNORES.slice(0, 2), p.edge); } }),
  deep: t => ({ pose: { mood: "shut", asleep: true, mouth: "flat", head: [0, 1] }, prop(p) { snore(p, t, SNORES, p.edge); } }),
  // The session is over: lights out.
  night: t => ({ night: true, pose: { mood: "shut", asleep: true, mouth: "flat", head: [0, 1], glow: -1 }, prop(p) { snore(p, t, SNORES, PAPER); } }),
};

/** Every scene there is. Names match VARIANTS and TOOL_VARIANTS in direct.js. */
export const SCENES = Object.freeze({ idle, talking, working, swarming, waiting, sad, dizzy, sick, party, asleep });

/** The scene for a state, a tool family and a version of it; the first version when there is no such one. */
export function sceneFor(state, family, variant) {
  const set = state === "working" ? working[family] || working.Other : SCENES[state] || idle;
  return Object.hasOwn(set, variant) ? set[variant] : state === "idle" ? idle.calm : Object.values(set)[0];
}
