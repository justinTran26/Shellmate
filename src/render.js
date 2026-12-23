/**
 * Puts a picture together: the backdrop, the guy in the pose his scene asks
 * for, his hat, and the prop. The only output is a 2D canvas context
 * (fillStyle and fillRect), so this runs against a fake context in tests.
 *
 * Who he is comes from guys.js and wardrobe.js, what he does from scenes.js.
 * Every picture is a function of its inputs; nothing is random.
 */
import { GUYS } from "./guys.js";
import { CREAM, Pen, WHITE, mix, near } from "./pen.js";
import { toolFamily } from "./rules.js";
import { helper, sceneFor } from "./scenes.js";
import { COLORS, drawHat, hatOn, isBareheaded } from "./wardrobe.js";

/** The screen, in the guy's own pixels. LEFT and TOP are where his (0, 0) is. */
export const SCREEN = Object.freeze({ W: 78, H: 52, LEFT: 12, TOP: 12 });
/** The size of a small picture of him on his own (see drawPortrait). */
export const PORTRAIT = Object.freeze({ W: 48, H: 48, LEFT: 4, TOP: 11 });
/** The size of a picture of just his face (see drawFace). */
export const FACE = Object.freeze({ W: 30, H: 30 });
/** The size of the plugin's icon (see drawIcon). */
export const ICON = Object.freeze({ W: 36, H: 36 });

const FRAME_MS = 80;        // pictures change this often: crisp steps, like the pixels
const FLOOR = 32;           // the row just under his feet
const HATCH_MS = 900;
const LAND_MS = 160;        // how long he takes to settle into a new pose
const GLUM_BELOW = 0.5;     // mood under this and he stops smiling
/** What his mood and energy do to the picture: whether he smiles, and how fast he breathes. */
export const bearing = ({ mood = 1, energy = 1 }) => ({ glum: mood < GLUM_BELOW, pace: energy < 0.15 ? 0.5 : energy < 0.4 ? 0.75 : 1 });
const NIGHT = "#3d4078";
const SICKLY = "#a3b76a";
const HELPER_X = -7;        // where a helper waits while he does something else
const GLANCE_S = 2;         // how long he looks at whoever needs you, and then at you

/** Whatever he was doing, he looks up at you and waves, with the hand that is free. With both on something he only looks up. `raised`: his hand is at the top of the wave. */
const greeting = ({ pose, over }, raised) => ({ ...pose, mood: "happy", look: [0, 0], mouth: "smile", up: false, head: [0, (over ? pose.head[1] : 0) - (raised ? 1 : 0)],
  ...(over ? {} : pose.reach ? { far: Number(raised) } : { wave: Number(raised) }) });
/** He looks to his side, where the other chats' mates are, and then at you: one of them needs you. */
const glancing = (pose, t) => (Math.floor(t / GLANCE_S) % 2 ? pose : { ...pose, mood: undefined, look: [1, 0], head: [1, pose.hold ? pose.head[1] : 0], awake: true });

/** A time cut to whole frames. */
const framed = ms => (Number.isFinite(ms) ? Math.floor(ms / FRAME_MS) * FRAME_MS : ms);

/** His two colours. The second gives way to cream when it would not show against the first. */
function coloursOf(look) {
  const a = COLORS[look.color], accent = GUYS[look.guy].accent;
  return { a, b: near(a, accent) ? CREAM : accent };
}

/** Where his near hand is when it is not at his side: on something, somewhere between the two ends of a wave, or at his chin. */
function handOf(guy, { reach, wave, chin }) {
  if (reach) return [reach[0] + guy.nudge, reach[1]];
  if (wave === undefined) return chin ? guy.chin : null;
  const [low, high] = guy.wave;
  return low.map((v, i) => Math.round(v + (high[i] - v) * wave));
}

/** Draw the guy himself, hat and all, but for the arm that is on something or in the air: that one comes last. */
function drawGuy(look, pose, time, { a, b }) {
  const guy = GUYS[look.guy], p = new Pen(a), full = { head: [0, 0], ...pose, reach: handOf(guy, pose) };
  const eyes = { style: look.eyes, mood: full.mood, look: full.look, awake: full.awake, flushed: full.flushed, blink: ((time % 4.3) + 4.3) % 4.3 < 0.13 };
  guy.draw(p, { a, b, bare: isBareheaded(look.hat), eyes, pose: full, time });
  p.at(guy.hat[0] + full.head[0], guy.hat[1] + full.head[1], () => drawHat(p, look.hat, guy.hat[2], guy.hat[3]));
  return p;
}

/**
 * Copy a pen's pixels to the canvas. With `waist`, that row is left out and
 * everything above it moves down one: a standing guy breathing out.
 */
function stamp(ctx, p, dx, dy, waist = 0) {
  p.each((x, y, c) => {
    if (waist && y === waist) return;
    ctx.fillStyle = c;
    ctx.fillRect(x + dx, y + dy + (waist && y < waist ? 1 : 0), 1, 1);
  });
}

function drawBackdrop(ctx, { W, H, LEFT, TOP }, sky, ground, floats, shift = 0) {
  const fill = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  fill(0, 0, W, H, sky);
  if (floats) fill(LEFT + shift + 13, TOP + FLOOR + 1, 15, 1, ground);
  else { fill(LEFT + shift + 8, TOP + FLOOR + 1, 25, 1, ground); fill(LEFT + shift + 11, TOP + FLOOR + 2, 19, 1, ground); }
}

/** The egg before the session starts. The longer it waits, the further the crack runs. A "whole" one, for a chat that has no mate, does not crack: nobody is coming. */
function drawEgg(ctx, a, since, now) {
  const p = new Pen(a), rock = Math.floor(now / 1400) % 2 ? Math.round(Math.sin(now / 180)) : 0;
  p.layer(() => {
    p.oval(20, 19, 10, 12, CREAM);
    p.inside(() => { p.oval(15, 12, 2.4, 2.4, a, true); p.oval(26, 17, 3, 3, a, true); p.oval(16, 26, 3, 2.4, a, true); });
  });
  for (let i = 0; i < Math.min(9, Math.floor(since / 350)); i++) p.box(12 + i * 2, 21 - (i % 2), 2, 1, p.edge);
  stamp(ctx, p, SCREEN.LEFT + EGG_SHIFT + rock, SCREEN.TOP);
}
const EGG_SHIFT = 7, STILL_SHIFT = 7;   // with nothing beside him he stands in the middle
/** How far to the right of his usual place he stands in a scene. */
export const shiftOf = ({ state, variant }) => (state === "egg" ? EGG_SHIFT : state === "idle" && variant === "still" ? STILL_SHIFT : 0);

/** Bits of shell flying off a guy who has just hatched. */
function drawShell(p, hatch) {
  const k = hatch / HATCH_MS;
  for (let i = 0; i < 6; i++) {
    const angle = -Math.PI * (0.12 + 0.152 * i), far = 12 + k * 14;
    p.layer(() => p.box(19 + Math.cos(angle) * far, 17 + Math.sin(angle) * far + k * k * 18, 3 - (i % 2), 2, CREAM));
  }
}

export function createRenderer(ctx) {
  // The little that is remembered between frames: the picture on screen, and when the pose last changed.
  let shown = "", lastPose = null, poseChangedAt = -Infinity;

  /**
   * @param {string} state one of STATES in pet.js
   * @param {{ tool?: string, act?: { variant: string, since: number }, babies?: number,
   *           hatch?: number, mood?: number, energy?: number, stuffed?: boolean, wear?: string, glance?: boolean, greet?: number }} info
   *        act and wear are the director's choice (direct.js); low mood stops him smiling, low energy slows his breathing.
   *        glance: another chat needs you. greet: the pointer is on him, and he waves: 1 with his hand up, 0 with it down
   * @param {number} now animation clock, ms
   * @param {object} look a normalized appearance (see appearance.js)
   */
  function draw(state, info, now, look) {
    const variant = (info.act && info.act.variant) || "", since = framed(Math.max(0, (info.act && info.act.since) || 0));
    const clock = framed(now), hatch = framed(info.hatch ?? Infinity), babies = info.babies || 0, { glum, pace } = bearing(info);
    const stuffed = info.stuffed === true, hat = hatOn(look, info.wear);
    const poseKey = [state, info.tool, variant].join(":");
    if (poseKey !== lastPose) { if (lastPose !== null) poseChangedAt = now; lastPose = poseKey; }
    const landing = now - poseChangedAt < LAND_MS && state !== "party";

    // Nothing is redrawn until something in the picture has changed.
    const key = [poseKey, since, clock, hatch, babies, glum, pace, landing, stuffed, info.glance, info.greet, look.guy, look.color, look.eyes, hat].join("|");
    if (key === shown) return;
    shown = key;

    const guy = GUYS[look.guy], colours = coloursOf(look), time = clock / 1000;
    if (state === "egg") {
      drawBackdrop(ctx, SCREEN, mix(colours.a, WHITE, 0.78), mix(colours.a, WHITE, 0.58), true, EGG_SHIFT);
      drawEgg(ctx, colours.a, variant === "whole" ? 0 : since, clock);
      return;
    }

    const scene = sceneFor(state, toolFamily(info.tool), variant)(since / 1000, { guy, babies, glum, hat });
    if (info.greet !== undefined) scene.pose = greeting(scene, info.greet > 0);
    else if (info.glance) scene.pose = glancing(scene.pose, since / 1000);
    const { a } = colours, tones = colours, air = scene.sick ? mix(a, SICKLY, 0.75) : a, light = scene.night ? NIGHT : WHITE;   // when he is ill it is in the air: he keeps his own colour
    const shift = shiftOf({ state, variant }), left = SCREEN.LEFT + shift;
    drawBackdrop(ctx, SCREEN, mix(air, light, scene.night ? 0.88 : 0.78), mix(air, light, scene.night ? 0.7 : 0.58), guy.floats, shift);

    const jump = scene.dy || 0;
    const bob = guy.floats ? Math.round(Math.sin(time * 2 * pace)) + (landing ? 1 : 0) : 0;
    const breathingOut = !guy.floats && !jump && (landing || (((time * pace) % 2.4) + 2.4) % 2.4 > 1.4);

    if (babies > 0 && toolFamily(info.tool) !== "Agent" && state !== "swarming") {   // a helper is still at work somewhere
      const mini = new Pen(a);
      helper(mini, guy, HELPER_X, -(Math.floor(time / 0.6) % 2), a, tones.b);
      stamp(ctx, mini, left, SCREEN.TOP);
    }
    if (scene.rear) { const p = new Pen(a); p.at(guy.nudge, 0, () => scene.rear(p, tones, time)); stamp(ctx, p, left, SCREEN.TOP); }
    const him = drawGuy({ ...look, hat: scene.hat ?? hat }, { ...scene.pose, stuffed, busy: Boolean(scene.prop) && !scene.over }, time, tones);
    stamp(ctx, him, left + (scene.dx || 0), SCREEN.TOP + bob + jump, breathingOut ? guy.waist : 0);
    const hand = handOf(guy, scene.pose), p = new Pen(a, him);
    if (scene.prop) p.at(scene.over || scene.pose.up ? 0 : guy.nudge, 0, () => scene.prop(p, tones, time));
    if (scene.over) guy.hands(p, a);
    if (scene.pose.reach) guy.arm(p, a, hand, breathingOut ? 1 : 0);   // in front of what it is on, and still there when he breathes
    stamp(ctx, p, left, SCREEN.TOP + (scene.over ? bob : 0));
    if (hand && !scene.pose.reach) {   // in the air, or at his chin, it goes where he goes
      const q = new Pen(a, him);
      q.at(scene.pose.chin ? scene.pose.head?.[0] || 0 : 0, 0, () => guy.arm(q, a, hand, 0));
      stamp(ctx, q, left + (scene.dx || 0), SCREEN.TOP + bob + jump, breathingOut ? guy.waist : 0);
    }
    if (hatch >= 0 && hatch < HATCH_MS) {
      const p = new Pen(a);
      drawShell(p, hatch);
      stamp(ctx, p, left, SCREEN.TOP);
    }
  }

  return { draw };
}

/** His face, close up, FACE.W by FACE.H: for telling eyes apart. */
export function drawFace(ctx, look) {
  const colours = coloursOf(look), [x, y] = GUYS[look.guy].face;
  ctx.fillStyle = mix(colours.a, WHITE, 0.78);
  ctx.fillRect(0, 0, FACE.W, FACE.H);
  stamp(ctx, drawGuy(look, {}, 100.6, colours), FACE.W / 2 - x, FACE.H / 2 - y);
}

/** The plugin's icon, ICON.W by ICON.H: a mate looking out of the egg he has just hatched from. Of him there is no more than fits in the shell: no tail, no hands. */
export function drawIcon(ctx, look, background) {
  const colours = coloursOf(look), { a } = colours, middle = ICON.W / 2, [faceX] = GUYS[look.guy].face, him = new Pen(a), shell = new Pen(a);
  drawGuy(look, { mood: "happy", mouth: "smile" }, 100.6, colours).each((x, y, c) => { if (y < 27 && Math.abs(x - faceX) < (y < 19 ? 15 : 12)) him.put(x, y, c); });
  shell.layer(() => {
    shell.oval(middle, 22, 13, 11, CREAM);
    shell.cut(() => { for (let x = 0; x < ICON.W; x++) shell.box(x, 0, 1, 23 + [3, 2, 1, 0, 1, 2][x % 6], CREAM); });   // where it broke
    shell.inside(() => { shell.oval(9, 29, 2.4, 2, a, true); shell.oval(25, 27, 2.6, 2, a, true); shell.oval(middle, 32, 2, 1.4, a, true); });
  });
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, ICON.W, ICON.H);
  stamp(ctx, him, middle - faceX, 2);
  stamp(ctx, shell, 0, 0);
}

/** A small still picture of him on his own, PORTRAIT.W by PORTRAIT.H: what the builder's buttons show. */
export function drawPortrait(ctx, look) {
  const colours = coloursOf(look);
  drawBackdrop(ctx, PORTRAIT, mix(colours.a, WHITE, 0.78), mix(colours.a, WHITE, 0.58), GUYS[look.guy].floats);
  stamp(ctx, drawGuy(look, {}, 100.6, colours), PORTRAIT.LEFT, PORTRAIT.TOP);
}
