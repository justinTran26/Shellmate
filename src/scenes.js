/**
 * What he does in each state: a pose for the guy (see guys.js) and one prop
 * (see props.js) that says what is going on. This is where an animation is
 * added or changed.
 *
 * House rules, so that what he is doing reads at a glance:
 * - One prop per scene, always in the same place, and one thing that moves.
 * - He looks at what he is working on, and at you when he wants something.
 * - Nothing is random. A scene depends only on how long it has been going on.
 *
 * A scene is a function of (t, { guy, babies, glum, hat }), t in seconds since
 * the state began, that returns:
 *   pose    see guys.js
 *   prop    (pen, colours, time) => void, drawn after him
 *   over    true: the prop is in front of him, with his hands on it
 *   dy      how far off the ground he is (negative is up)
 *   dx      how far he has moved sideways
 *   hat     what he has on his head, where that is not what he came with
 *   sick, night   change the colours of the whole picture
 */
import { PAPER, WHITE } from "./pen.js";
import {
  BRICKS, HUE, SIGNS, THOUGHTS, THOUGHT_S, board, brickAt, bubble, bulb, cake, clipboard, cross, downArrow, exclamation, flag, folder, gear, globe, launch,
  loopArrow, magicHat, magnifier, mug, okay, openBox, page, parcel, pencil, pieces, plane, plug, puff, pullSign, question, rainCloud, rocket, suitcase, sweat,
  terminal, thermometer, thought, tick, trophy, wall, zed,
} from "./props.js";

const { abs, floor, max, min, round, sin, PI } = Math;
/** The item of a list to show at time t, moving on every `every` seconds, for ever. */
const at = (list, t, every) => list[floor(t / every) % list.length];
/** 0 or 1, changing every `every` seconds. */
const beat = (t, every) => floor(t / every) % 2;
const clamp = (v, lo, hi) => max(lo, min(hi, v));
/** Where a hand holds the tool whose business end is at (x, y). */
const grip = (x, y) => [x - 9, y + 9];

/* ---- thinking, the longer the further along; and your turn ---- */

/** He holds up a flag: it goes up, and then it waves. */
const flagging = (t, guy, mouth, c, sign) => ({ pose: { mouth, reach: [44 + guy.nudge, 21] }, prop(p) { flag(p, 3 + max(0, round(6 - t * 20)), t, c, sign); } });

const idle = {
  still: () => ({ pose: {} }),   // no prop: for showing off his looks
  // The prompt is still sinking in: the bulb is off, and dots count up under it.
  pondering: t => ({
    pose: { look: [1, -1], mouth: "flat" },
    prop(p) { bulb(p, false); for (let i = 0; i < 3; i++) p.box(47 + i * 4, 25, 2, 2, floor(t / 0.35) % 4 > i ? p.ink : HUE.text); },
  }),
  calm: (t, { glum }) => ({ pose: { look: [1, -1], mouth: glum ? "flat" : "smile" }, prop(p) { bulb(p, true, !beat(t, 0.7)); } }),
  // Stuck on something hard: it flickers.
  restless: t => { const on = "1101001011"[floor(t / 0.16) % 10] === "1"; return { pose: { look: [1, -1], head: [at([0, 0, 1, 0, 0, -1], t, 0.5), 0], mouth: "flat" }, prop(p) { bulb(p, on); } }; },
  // Working it out: in his mind he turns over something of his own.
  puzzling: (t, { guy }) => ({ pose: { look: [1, -1], mouth: "flat" }, prop(p, { b }) { thought(p); THOUGHTS[guy.thought](p, t % THOUGHT_S, b); } }),
  // This will take a while: he has made himself something hot, and now and then he enjoys it.
  patient: (t, { guy }) => { const isSipping = t % 6 > 4.4 && t % 6 < 5.6; return {
    pose: { mood: isSipping ? "happy" : undefined, look: [1, -1], mouth: isSipping ? "smile" : "flat", reach: [43 + guy.nudge, 23] }, prop(p, { b }) { mug(p, b, guy.mark, t); },
  }; },
  // His turn is over: done, or stopped by you.
  done: (t, { guy, glum }) => flagging(t, guy, glum ? "flat" : "smile", HUE.green, SIGNS.tick),
  stopped: (t, { guy }) => flagging(t, guy, "flat", HUE.blue, SIGNS.pause),
  // You said no. Fair enough: two nods.
  nod: t => { const down = t < 1.2 && t % 0.6 > 0.2 && t % 0.6 < 0.5; return { pose: { mood: down ? "shut" : undefined, awake: true, mouth: "smile", head: [0, down ? 2 : 0] }, prop: okay }; },
  // Room was made in the context: he lets go of his breath.
  relieved: t => { const u = (t % 1.6) / 1.6; return { pose: { mood: "shut", mouth: u < 0.6 ? "open" : "smile", head: [0, u < 0.6 ? 1 : 0] }, prop(p) { puff(p, u); } }; },
  birthday: t => ({ pose: { mood: "happy", mouth: beat(t, 1) ? "smile" : "open", head: [0, -beat(t, 1)] }, prop(p) { cake(p, beat(t, 0.4)); } }),
  goodbye: t => { const w = beat(t, 0.2); return { pose: { mood: "happy", mouth: "smile", reach: [40, 8 + w * 4], glow: 1 }, prop: suitcase }; },
};

/* ---- talking ---- */

/** Lines of text appearing in a bubble, one after another. */
const say = (p, widths, n) => { for (const [i, w] of widths.entries()) { p.box(47, 7 + i * 4, clamp(n, 0, w), 1, HUE.dark); n -= w; } };
const speaking = (t, glum) => (beat(t, 0.17) ? "open" : glum ? "flat" : "smile");

const talking = {
  aside: (t, { glum }) => ({ pose: { mouth: speaking(t, glum) }, prop(p) { bubble(p, 17, 11); say(p, [9, 6], t * 12); } }),
  explain: (t, { glum }) => {
    const u = t % 3.4, lines = at([[12, 9, 6], [10, 12, 8], [12, 7, 11]], t, 3.4);
    return { pose: { mouth: speaking(t, glum) }, prop(p) { bubble(p, 20, 16); say(p, lines, u * 13); } };
  },
  report: t => ({ pose: { mood: "happy", mouth: t < 1.6 ? speaking(t) : "smile" }, prop(p) { bubble(p, 20, 16); say(p, [12, 9], t * 16); if (t > 1.3) tick(p, 54, 17, 2); } }),
};

/* ---- working, by tool family (see toolFamily in rules.js) ---- */

const LENS_PATH = [[50, 9], [53, 9], [56, 10], [56, 13], [53, 14], [50, 15], [50, 18], [53, 19], [56, 19], [54, 15], [51, 12], [50, 10]];

/** A magnifying glass held over whatever `under` draws. */
function looking([x, y], under) {
  return { pose: { look: [1, y > 14 ? 1 : 0], mouth: "flat", reach: grip(x, y + 1) }, prop(p) { under(p); magnifier(p, x, y); } };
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
  const u = t % 4;
  return {
    over: true,
    pose: { hold: true, head: [0, -(guy.lift || 0)], look: [at([-1, -1, 0, 1, 1, -1, 0, 1], u, 0.42), 1], mouth: "flat" },
    prop(p) {
      const [x, y] = guy.book, paper = kind === "code" ? HUE.screen : PAPER;
      p.layer(() => p.round(x - 12, y, 25, 10, 1, HUE.cover, true));
      p.layer(() => { p.box(x - 11, y - 1, 11, 9, paper); p.box(x + 1, y - 1, 11, 9, paper); p.box(x, y, 1, 8, kind === "code" ? "#1d2436" : "#dcccae"); if (kind === "code") { p.box(x - 11, y - 1, 11, 1, HUE.dark); p.box(x + 1, y - 1, 11, 1, HUE.dark); } });   // a dark page has a lighter edge, to show against a dark guy
      PRINT[kind](p, x, y);
      if (u > 3.4) {   // the page turns
        const w = [9, 4, -4, -9][min(3, floor((u - 3.4) / 0.15))];
        p.layer(() => p.poly([[x, y + 8], [x, y - 1], [x + w, y - 5], [x + w, y + 4]], kind === "code" ? HUE.dark : WHITE));
      }
    },
  };
};

/** A terminal, with his hand on the keys. */
const typing = (t, screen) => ({ pose: { look: [1, 0], mouth: "flat", reach: [39, 25 + beat(t, 0.14)] }, prop(p) { terminal(p); screen(p); } });

/** A branch that leaves the main line and comes back. */
const branch = (p, t) => {
  const path = [[46, 19], [49, 13], [56, 13], [59, 19]], u = min(2.99, (t % 3) * 1.3), leg = floor(u), f = u - leg;
  p.box(45, 19, 16, 1, HUE.dim);
  for (let i = 0; i < 3; i++) p.line(path[i], path[i + 1], 1, HUE.purple);
  for (const [x, y] of path) p.box(x - 1, y - 1, 3, 3, WHITE);
  p.box(path[leg][0] + (path[leg + 1][0] - path[leg][0]) * f - 1, path[leg][1] + (path[leg + 1][1] - path[leg][1]) * f - 1, 3, 3, HUE.orange);
};

/** An install, for one who came with a hard hat: he builds it himself, brick by brick. */
const building = t => {
  const u = (t % 3) / 3 * (BRICKS + 1), n = min(BRICKS, 1 + floor(u)), drop = n > floor(u) && u % 1 < 0.4 ? 2 : 0, [x, y] = brickAt(n);
  return { pose: { look: [1, y > 18 ? 1 : 0], mouth: "smile", reach: [min(x - 5, 50), y - drop - 1] }, prop(p) { wall(p, n, drop); } };
};

/** Something is about to go out of the door. What it ends in is the party for it: the box is shut, the rocket flies, the page has become a paper plane. */
const shipping = {
  // A commit: he packs, sheet after sheet.
  commit: t => {
    const u = t % 1.2, drop = u > 0.95 ? 0 : max(0, round(11 - max(0, u - 0.35) * 26));
    return { pose: { look: [1, drop > 5 ? 0 : 1], mouth: "smile", reach: [43, 17 - min(4, drop >> 1)] }, prop(p) { openBox(p, drop); } };
  },
  // A push, or a release: any moment now.
  push: t => ({ pose: { look: [1, 0], mouth: beat(t, 0.6) ? "open" : "smile", reach: [41, 14], glow: 1 }, prop(p) { launch(p, beat(t, 0.1), (t % 1.2) / 1.2); } }),
  // A pull request: he writes down what it is for, two lines of it, and looks it over.
  pr: t => {
    const u = t % 2.4, n = min(9, floor(u * 7)), row = n < 5 ? 0 : 1, long = [9, 7], done = [row ? 9 : n * 2, row ? min(7, (n - 5) * 2) : 0];
    return { pose: { look: [1, 1], mouth: "flat", reach: [44, 24 + beat(t, 0.15)] }, prop(p) {
      page(p); pullSign(p, 47, 8);
      for (const [i, w] of done.entries()) p.box(48, 21 + i * 3, w, 1, HUE.text);
      if (u < 1.9) pencil(p, 48 + min(long[row], done[row]), 21 + row * 3);
    } };
  },
  // A merge: two pieces that belong together.
  merge: t => {
    const u = t % 1.8, gap = u < 0.4 ? 2 : max(0, 2 - round((u - 0.4) * 8));
    return { pose: { look: [1, 0], mouth: gap ? "flat" : "smile", reach: [41 - gap, 18] }, prop(p) {
      pieces(p, gap);
      if (!gap && u < 1.2) for (const [x, y] of [[53, 4], [48, 5], [59, 5]]) p.box(x, y, 1, 2, HUE.amber);
    } };
  },
};

const working = {
  Read: { code: reading("code"), docs: reading("docs"), data: reading("data") },
  // A new page filling up with words.
  Write: { pencil: t => {
    const full = [8, 7, 8, 5], n = min(27.9, (t % 4.4) * 8);
    let left = floor(n), row = 0;
    while (row < 3 && left >= full[row]) left -= full[row++];
    const x = 48 + min(left, full[row]), y = 10 + row * 4 - (beat(t, 0.125) && n < 27 ? 1 : 0);
    return { pose: { look: [1, row > 1 ? 1 : 0], reach: grip(x, y) }, prop(p) {
      page(p);
      full.forEach((w, i) => p.box(48, 10 + i * 4, i < row ? w : i === row ? min(left, w) : 0, 1, HUE.dark));
      pencil(p, x, y);
    } };
  } },
  // A page that is already written: one line after another turns from red to green under the pencil.
  Edit: { diff: t => {
    const EACH = 1.8, widths = [9, 7, 9, 6], done = floor(t / EACH) % 5, u = t % EACH, over = done === 4;   // then it holds for a moment
    const row = min(done, 3), n = over ? widths[3] : min(widths[row], floor(max(0, u - 0.5) * 9)), y = 10 + row * 4;
    const busy = n > 0 && n < widths[row] && beat(t, 0.125) ? 1 : 0;
    return { pose: { look: [1, row > 1 ? 1 : 0], reach: grip(48 + n, y - busy) }, prop(p) {
      page(p);
      widths.forEach((w, i) => {
        const fixed = i < row || over ? w : i === row ? n : 0;
        p.box(48, 9 + i * 4, w, 2, i === row && !over ? HUE.red : HUE.text);
        p.box(48, 9 + i * 4, fixed, 2, HUE.green);
      });
      pencil(p, 48 + n, y - busy);
    } };
  } },
  Bash: {
    run: t => typing(t, p => {
      const u = t % 3.8, n = min(9, floor(u * 7));
      p.put(45, 11, HUE.mint); p.put(46, 12, HUE.mint); p.put(45, 13, HUE.mint);   // the prompt
      p.box(48, 12, n, 1, WHITE);
      if (n < 9 && beat(u, 0.2)) p.box(49 + n, 11, 1, 3, WHITE);
      [[1.7, 12], [2.1, 8], [2.5, 14]].forEach(([from, w], i) => { if (u > from) p.box(45, 16 + i * 3, w, 1, i === 2 ? HUE.mint : HUE.dim); });
    }),
    // Checks being ticked off.
    test: t => typing(t, p => {
      const n = floor((t % 3.6) / 0.9);
      for (let i = 0; i < 3; i++) {
        const y = 11 + i * 5;
        if (i < n) p.art(["....X", "X..X.", ".XX.."], 45, y - 1, HUE.mint);
        else if (i > n || beat(t, 0.25)) p.box(46, y, 2, 2, i > n ? HUE.dim : HUE.gold);
        p.box(52, y, [8, 6, 8][i], 1, i < n ? HUE.mint : HUE.dim);
      }
    }),
    git: t => typing(t, p => branch(p, t)),
    // A push, on a Friday afternoon: he keeps glancing at you, and sweats.
    friday: (t, { guy }) => {
      const scene = typing(t, p => branch(p, t)), [x, y] = guy.face;
      return { pose: { ...scene.pose, look: beat(t, 0.75) ? [0, 0] : [1, 0], awake: true, mouth: "sad" }, prop(p) { scene.prop(p); sweat(p, x - 15 - guy.nudge, y - 9 + round((t % 1) * 9)); } };
    },
    // Something coming down, and a bar filling up.
    install: (t, { hat }) => hat === "hardhat" ? building(t) : typing(t, p => {
      const y = 10 + floor(t / 0.2) % 3;
      p.box(52, y, 3, 3, HUE.mint); p.art(["XXXXXXX", ".XXXXX.", "..XXX..", "...X..."], 50, y + 3, HUE.mint);
      p.box(46, 20, 14, 3, HUE.dim); p.box(47, 21, floor((t % 3) / 3 * 13), 1, WHITE);
    }),
    ...shipping,
  },
  // Looking for words in a file.
  Grep: { magnifier: t => looking(at(LENS_PATH, t, 0.334), p => {
    page(p);
    [6, 9, 7, 9, 5, 8].forEach((w, i) => p.box(48, 9 + i * 3, w, 1, HUE.text));
  }) },
  // Looking for files: papers come up out of the folder.
  Glob: { folders: t => looking(at([[50, 17], [53, 16], [56, 17], [53, 18]], t, 0.45), p => folder(p, at([0, 2, 5, 7, 7, 7, 5, 2], t, 0.2))) },
  WebSearch: { globe: t => looking(at([[50, 15], [53, 13], [56, 15], [53, 17]], t, 0.45), p => globe(p, 52, 13, 9, t / 4)) },
  WebFetch: { download: t => ({ pose: { look: [1, 0] }, prop(p) { globe(p, 52, 9, 7, t / 4); downArrow(p, 52, 18 + at([0, 1, 2, 3], t, 0.16), HUE.blue); } }) },
  // Off you go: helpers hop out to his side.
  Agent: { helper: (t, { guy, babies }) => ({
    pose: { look: [1, 0], reach: t < 0.7 ? [39, 21] : null },
    prop(p, { a, b }) {
      for (let i = 0; i < clamp(babies, 1, 2); i++) {
        const u = t - i * 1.1;
        if (u >= 0) helper(p, guy, round(min(i ? 46 : 57, 41 + u * 12)), u < 1.5 ? -round(abs(sin(u * 7)) * 3) : -beat(u, 0.4), a, b);
      }
    },
  }) },
  Todo: { checklist: t => ({ pose: { look: [1, 0] }, prop(p) {
    const n = floor((t % 3.6) / 0.8);
    clipboard(p);
    for (let i = 0; i < 3; i++) {
      const y = 10 + i * 5;
      p.box(47, y, 4, 4, HUE.text); p.box(48, y + 1, 2, 2, PAPER); p.box(53, y + 1, [6, 4, 5][i], 1, HUE.dark);
      if (i < n) p.art([".....X", "....XX", "X..XX.", "XXXX..", ".XX..."], 47, y - 1, HUE.green);
    }
  } }) },
  Mcp: { plug: t => ({ pose: { look: [1, 0], mouth: t < 0.7 ? "flat" : "smile" }, prop(p) { plug(p, round(clamp((t - 0.3) / 0.3, 0, 1) * 4) - 1, t < 0.7 ? HUE.red : beat(t, 0.5) ? HUE.mint : HUE.green); } }), ...shipping },
  Other: { busy: t => ({ pose: { look: [1, 0], mouth: "flat" }, prop(p) { gear(p, 52, 14, t * 0.9); } }) },
};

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
const hop = (t, i, n) => { const u = (((t - i * SWARM_S / n) % SWARM_S) + SWARM_S) % SWARM_S; return u < 0.5 ? -round(sin(u / 0.5 * PI) * 3) : 0; };
/** `spots`: where each one stands, as [x, how far up]. Those at the back are named first, so that the front ones are drawn over them. */
const swarm = spots => (t, { guy }) => ({
  pose: { look: [1, 0], mouth: "smile" },
  prop(p, { a, b }) { spots.forEach(([x, up], i) => helper(p, guy, x, hop(t, i, spots.length) - up, a, b)); },
});
const swarming = {
  // One or two of them. (How many there are is not drawn beyond that: the words say it.)
  buzz: (t, info) => swarm(info.babies === 1 ? [[52, 0]] : [[48, 0], [58, 0]])(t, info),
  // A huddle of three, one behind the other two: side by side they would not fit beside him.
  hive: swarm([[52, 7], [47, 0], [57, 0]]),
};

/* ---- waiting for you ---- */

const waiting = {
  notice: () => ({ pose: { awake: true, mouth: "open", reach: [40, 13], glow: 1 }, prop(p) { question(p); } }),
  // At the end of a turn. It can wait, so he holds up a sign and does not go on about it.
  question: t => { const y = 3 + max(0, round(8 - t * 26)); return { pose: { awake: true, mouth: "smile", reach: [44, min(27, y + 19)], glow: 1 }, prop(p) { board(p, y); } }; },
  wave: t => { const u = t % 2.4, w = u < 1.4 ? beat(u, 0.2) : 0; return { pose: { awake: true, head: [0, -w], mouth: "open", reach: [40, u < 1.4 ? 11 + w * 3 : 13], glow: 1 }, prop(p) { question(p, 48, 4 - w); } }; },
  impatient: t => { const w = beat(t, 0.16); return { dy: -w, pose: { awake: true, mouth: "open", reach: [40, 10 + w * 4], glow: 1 }, prop(p) { exclamation(p, 48, 4 - w); exclamation(p, 56, 4 - w); } }; },
};

/* ---- something failed ---- */

const sad = {
  // One call failed: a small cross drops in.
  wince: t => ({ pose: { mood: "sad", mouth: "flat" }, prop(p) { cross(p, 52, 13 - max(0, round(6 - t * 30)), 3, 3); } }),
  // The tests failed: a big one, and it shakes him.
  crushed: t => ({ pose: { mood: "sad", mouth: "sad", head: [t < 0.5 ? beat(t, 0.1) * 2 - 1 : 0, 2], glow: -1 }, prop(p) { cross(p, 52 + (t < 0.5 ? beat(t, 0.1) : 0), 13, 5); } }),
  // Failure after failure.
  raincloud: t => ({ pose: { mood: "sad", mouth: "sad", head: [0, 2], glow: -1 }, prop(p) { rainCloud(p, t); } }),
};

/** Going in circles. His eyes go round with it. */
const ROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const dizzy = {
  woozy: t => ({ pose: { look: at(ROUND, t, 0.18), mouth: "flat" }, prop(p) { loopArrow(p, 52, 14, 7, t * 3, HUE.orange); } }),
  spinning: t => ({ dx: at([0, 1, 1, 0, -1, -1], t, 0.16), pose: { look: at(ROUND, t, 0.09), mouth: "open", glow: -1 }, prop(p) { loopArrow(p, 52, 14, 7, t * 7, HUE.red); } }),
};

/** An API error is a fever. */
const sick = {
  thermometer: t => ({ sick: true, pose: { mood: "sad", mouth: "flat", head: [0, 1], glow: -1 }, prop(p) { thermometer(p, min(0.7, t * 0.5)); } }),
  // And another: it goes all the way up, and rattles.
  fever: t => ({ sick: true, pose: { mood: "sad", mouth: "sad", head: [t % 1.6 < 0.4 ? beat(t, 0.1) : 0, 2], glow: -1 }, prop(p) {
    thermometer(p, 1, beat(t, 0.12));
    for (const [x, y] of [[44, 3], [44, 8], [60, 3], [60, 8]]) p.box(x, y + beat(t, 0.4), 2, 1, HUE.red);
  } }),
};

/* ---- something went right ---- */

const JUMP = { happy: { mood: "happy", mouth: "open", up: true, glow: 1 } };
/** Three jumps, then a breather. */
const jumps = (t, high) => (t % 2.4 < 1.5 ? -round(abs(sin((t % 2.4) / 0.5 * PI)) * high) : 0);
/** For one who came with a top hat: he takes it off, and out of it comes a rabbit, or two. */
const magic = (t, xs) => { const u = t % 2.4; return { hat: "none", pose: JUMP.happy, prop(p) { magicHat(p, xs, round(clamp(min(u / 0.3, (2.4 - u) / 0.2), 0, 1) * 15) - (u > 0.4 && u < 2 ? beat(u, 0.2) : 0)); tick(p, 52, 26, 2); } }; };
const party = {
  cheer: (t, { hat }) => hat === "tophat" ? magic(t, [53]) : { dy: jumps(t, 4), pose: JUMP.happy, prop(p) { tick(p, 50, 18); } },
  encore: (t, { hat }) => hat === "tophat" ? magic(t, [49, 58]) : { dy: jumps(t, 4), pose: JUMP.happy, prop(p) { tick(p, 49, 14, 3); if (t > 0.4) tick(p, 55, 23, 3); } },
  // A commit: it goes into its box, and the box is shut.
  committed: t => { const u = t % 2.4, drop = u < 0.5 ? 10 - round(u * 20) : 0; return { dy: jumps(t, 2), pose: JUMP.happy, prop(p) { parcel(p, drop); if (u > 0.7) tick(p, 53, 23, 2); } }; },
  // A pull request: off to whoever reads it, with a trail behind it.
  opened: t => ({ dy: jumps(t, 4), pose: JUMP.happy, prop(p) {
    for (const [i, [x, y]] of [[43, 24], [46, 22], [49, 19]].entries()) if ((floor(t / 0.3) + i) % 3) p.box(x, y, 2, 1, WHITE);
    plane(p, 62, 7 + at([0, -1, -2, -2, -1, 0, 1, 1], t, 0.3));
  } }),
  // A push, a merge or a release: off it goes.
  shipped: t => ({ dy: jumps(t, 4), pose: JUMP.happy, prop(p) { rocket(p, t); } }),
  victory: t => ({ dy: jumps(t, 3), pose: JUMP.happy, prop(p) { trophy(p); if (beat(t, 0.4)) { p.box(61, 1, 1, 3, WHITE); p.box(60, 2, 3, 1, WHITE); } } }),
};

/* ---- asleep ---- */

const snore = (p, t, sizes, c) => sizes.forEach(([x, y, n], i) => { if (t % 4.2 > 0.5 + i * 0.7) zed(p, x, y + beat(t + i * 0.5, 0.5), n, c); });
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
