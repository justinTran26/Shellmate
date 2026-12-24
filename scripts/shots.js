#!/usr/bin/env node
/**
 * Draws the pet to a PNG without a browser: the README picture, the plugin's
 * icon, and contact sheets for checking poses by eye. Standard library only. The renderer needs
 * nothing but fillRect, so a plain pixel buffer stands in for the canvas.
 *
 *   npm run shots -- --help        every option, with examples
 *   npm run shots -- --all         every pose in the Preview menu -> shots.png
 *   npm run shots                  the README picture -> docs/lineup.png
 *   npm run shots -- --icon        the plugin's icon -> .claude-plugin/icon.png
 *
 * Exit codes: 0 done, 1 something went wrong while drawing or saving,
 * 2 the command line was not understood (nothing is drawn or written).
 */
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { DEFAULT_APPEARANCE, PARTS, normalizeAppearance } from "../src/appearance.js";
import { PREVIEWS } from "../src/labels.js";
import { ICON, SCREEN, createRenderer, drawIcon } from "../src/render.js";
import { COLORS } from "../src/wardrobe.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** A drawing surface with just enough of the canvas API for the renderer. */
export function pixelCanvas(width, height) {
  const data = new Uint8Array(width * height * 4);
  let rgb = [0, 0, 0];
  const ctx = {
    set fillStyle(colour) {
      const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(colour));
      if (!hex) throw new Error("shots.js only understands hex colours, got " + colour);
      const h = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join("") : hex[1];
      rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    },
    fillRect(x, y, w, h) {
      for (let j = Math.max(0, y); j < Math.min(height, y + h); j++) {
        for (let i = Math.max(0, x); i < Math.min(width, x + w); i++) data.set([rgb[0], rgb[1], rgb[2], 255], (j * width + i) * 4);
      }
    },
    clearRect() { data.fill(0); },
  };
  return { ctx, data, width, height };
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = bytes => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** Encode RGBA pixels as a PNG file. */
export function encodePng(data, width, height) {
  const chunk = (type, body) => {
    const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, "ascii");
    const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);                                      // 8 bits per channel, RGBA
  const rows = Buffer.alloc(height * (width * 4 + 1));                 // each row starts with a filter byte (0 = none)
  for (let y = 0; y < height; y++) rows.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Draw one pose and return its pixels. The pet is given a moment to settle into place first. */
export function renderPose(pose, { look = {}, now = 2300, since = 3000, mood = 1, energy = 1 } = {}) {
  const { W, H } = SCREEN;
  const canvas = pixelCanvas(W, H);
  const renderer = createRenderer(canvas.ctx);
  const [state, tool = "", variant = ""] = pose.split(":");
  const info = { tool, act: { variant, since }, babies: tool === "Agent" ? 1 : 0, hatch: Infinity, mood, energy };
  const appearance = normalizeAppearance({ ...DEFAULT_APPEARANCE, ...look });
  for (let t = now - 640; t <= now; t += 16) renderer.draw(state, info, t, appearance);
  return canvas;
}

/** Lay cells out in a grid, each scaled up by a whole number so pixels stay crisp. */
export function contactSheet(cells, { cols = 4, scale = 4, gap = 1 } = {}) {
  const { W, H } = SCREEN;
  const rows = Math.ceil(cells.length / cols);
  const width = cols * W * scale + (cols + 1) * gap, height = rows * H * scale + (rows + 1) * gap;
  const sheet = pixelCanvas(width, height);
  sheet.data.fill(255);
  for (let i = 3; i < sheet.data.length; i += 4) sheet.data[i] = 255;
  cells.forEach((cell, k) => {
    const ox = gap + (k % cols) * (W * scale + gap), oy = gap + Math.floor(k / cols) * (H * scale + gap);
    for (let y = 0; y < H * scale; y++) for (let x = 0; x < W * scale; x++) {
      const from = (Math.floor(y / scale) * W + Math.floor(x / scale)) * 4;
      sheet.data.set(cell.data.subarray(from, from + 4), ((oy + y) * width + ox + x) * 4);
    }
  });
  return sheet;
}

/** The picture in the README: every mate once, each in the middle of something. */
const LINEUP = [
  ["idle::calm", {}],
  ["working:Read:docs", { guy: "dino", color: "sky", hat: "bucket" }],
  ["party::cheer", { guy: "cat", color: "orange", eyes: "closed" }],
  ["waiting::wave", { guy: "wisp", color: "mint" }],
  ["working:Bash:run", { guy: "penguin", color: "sky", hat: "headphones" }],
  ["working:Edit:diff", { guy: "meerkat", color: "orange", eyes: "big" }],
  ["working:Todo:checklist", { guy: "sprout", color: "coral" }],
  ["talking::report", { guy: "handheld", color: "violet" }],
];
const LINEUP_FILE = "docs/lineup.png";

/** The plugin's icon: 1008 pixels square, where the plugin directory takes 512 to 2048. */
export function renderIcon({ scale = 28 } = {}) {
  const { W, H } = ICON, big = pixelCanvas(W * scale, H * scale);
  // Every rectangle goes straight to its size: there is nothing to smooth.
  drawIcon({ set fillStyle(colour) { big.ctx.fillStyle = colour; }, fillRect(x, y, w, h) { big.ctx.fillRect(x * scale, y * scale, w * scale, h * scale); } },
    normalizeAppearance({ guy: "dino", color: "sky", eyes: "blocks", hat: "none" }), COLORS.gold);
  return big;
}
const ICON_FILE = ".claude-plugin/icon.png";
const SHEET_FILE = "shots.png";
/** Bigger than this and the picture is almost certainly a typo, not a wish. */
const MAX_PIXELS = 40_000_000;

/* ---- command line ---- */

/** The command line could not be understood. Reported without a stack trace, with exit code 2. */
export class UsageError extends Error {}

/** Options that take a number: [least, most, whole numbers only, what it is]. */
const NUMBERS = Object.freeze({
  scale: [1, 16, true, "screen pixels per pet pixel"],
  cols: [1, 64, true, "poses per row"],
  frames: [1, 64, true, "moments to draw of each pose"],
  step: [0, 60000, false, "milliseconds between frames"],
  now: [0, 3600000, false, "the animation clock, in milliseconds"],
  since: [0, 3600000, false, "milliseconds the pet has been in the pose"],
  mood: [0, 1, false, "recent success rate of tool calls"],
  energy: [0, 1, false, "share of the token budget left"],
});
const TEXTS = ["out", "look"];
const FLAGS = ["all", "icon", "list", "raw", "help"];

const DEFAULTS = Object.freeze({
  scale: 4, cols: 0, frames: 1, step: 150, now: 2300, since: 3000, mood: 1, energy: 1,
  out: "", look: {}, all: false, icon: false, list: false, raw: false, help: false, poses: [],
});

export const HELP = `Draw the pet to a PNG, with no browser.

Usage
  npm run shots -- [options] [pose ...]
  node scripts/shots.js [options] [pose ...]

What gets drawn
  (nothing named)      the README picture: every mate, written to ${LINEUP_FILE}
  --icon               the plugin's icon, written to ${ICON_FILE}
  --all                every pose in the page's Preview menu
  pose ...             just those. A pose is state:tool:variant, as --list shows them.
                       Part of a pose draws everything under it:
                         sad                every version of "sad"
                         working:Bash       every version of the Bash pose
                         sad:crushed        short for sad::crushed
                         Bash:test          short for working:Bash:test
  --list               print every pose and stop

Options
  --out FILE           where to write (default ${SHEET_FILE}); must end in .png
  --scale N            ${NUMBERS.scale[3]}, ${NUMBERS.scale[0]} to ${NUMBERS.scale[1]} (default ${DEFAULTS.scale})
  --cols N             ${NUMBERS.cols[3]} (default: up to 6, or one row per pose with --frames)
  --frames N           ${NUMBERS.frames[3]}, ${NUMBERS.frames[0]} to ${NUMBERS.frames[1]} (default ${DEFAULTS.frames})
  --step MS            ${NUMBERS.step[3]} (default ${DEFAULTS.step})
  --now MS             ${NUMBERS.now[3]} (default ${DEFAULTS.now})
  --since MS           ${NUMBERS.since[3]} (default ${DEFAULTS.since})
  --look K=V,K=V       the pet's look, e.g. guy=dino,color=coral. A wrong name lists the choices.
  --mood 0..1          ${NUMBERS.mood[3]} (default ${DEFAULTS.mood})
  --energy 0..1        ${NUMBERS.energy[3]} (default ${DEFAULTS.energy})
  --raw                draw pose names as given, without checking them against --list
                       (for a version you are still adding)
  -h, --help           show this and stop

Options may also be written --name=value.

Examples
  npm run shots -- --all
  npm run shots -- working:Bash:test sad::crushed
  npm run shots -- --frames 6 --step 150 waiting::wave
  npm run shots -- --look guy=dino,color=coral --scale 6 --out dino.png party

Exit codes
  0  the picture was written (or --help / --list was printed)
  1  drawing or saving failed
  2  the command line was not understood; nothing was written
`;

const lower = text => String(text).toLowerCase();

/** Names from `known` that look like what was typed: a shared beginning, or one inside the other. */
function nearest(typed, known) {
  const want = lower(typed).replace(/[^a-z0-9]/g, "");
  if (!want) return [];
  return known.filter(name => {
    const have = lower(name).replace(/[^a-z0-9]/g, "");
    return have.includes(want) || want.includes(have) || (want.length >= 3 && have.startsWith(want.slice(0, 3)));
  }).slice(0, 6);
}
const hint = (typed, known) => { const near = nearest(typed, known); return near.length ? ` Did you mean ${near.join(", ")}?` : ""; };

/**
 * The listed poses a typed name stands for. A full name gives that pose; part
 * of one gives every pose under it. The names the Preview menu shows work too
 * ("thinking" for idle, "oops" for sad). Case does not matter.
 */
export function matchPoses(typed, previews = PREVIEWS) {
  const spec = lower(typed).trim().replace(/\s*:\s*/g, ":").replace(/:+$/, "");
  if (!spec) return [];
  const under = (prefix, names) => previews.filter((_, k) => names[k] === prefix || names[k].startsWith(prefix + ":")).map(([pose]) => pose);
  const poses = previews.map(([pose]) => lower(pose));
  const labels = previews.map(([, label]) => lower(label).replace(/\s*:\s*/g, ":"));
  const parts = spec.split(":");
  const tries = [spec];
  if (parts.length === 2 && parts[0] !== "working") tries.push(parts[0] + "::" + parts[1]);   // sad:crushed
  if (parts[0] !== "working") tries.push("working:" + spec);                                    // Bash, Bash:test
  for (const prefix of tries) { const found = under(prefix, poses); if (found.length) return found; }
  return under(spec, labels);
}

/** Up to four listed poses that share the most words (or beginnings of words) with what was typed. */
function closestPoses(typed, previews) {
  const words = text => lower(text).split(/[^a-z0-9]+/).filter(Boolean);
  const alike = (a, b) => a === b || (a.length >= 3 && b.length >= 3 && a.slice(0, 3) === b.slice(0, 3));
  const want = words(typed);
  return previews
    .map(([pose, label], k) => ({ pose, k, score: want.filter(w => [...words(pose), ...words(label)].some(h => alike(w, h))).length }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score || a.k - b.k)
    .slice(0, 4)
    .map(x => x.pose);
}

function parseNumber(name, text) {
  const [least, most, whole, what] = NUMBERS[name];
  const value = text === undefined || String(text).trim() === "" ? NaN : Number(text);
  if (!Number.isFinite(value) || value < least || value > most || (whole && !Number.isInteger(value))) {
    throw new UsageError(`--${name} (${what}) must be ${whole ? "a whole number" : "a number"} from ${least} to ${most}, got ${text === undefined ? "nothing" : `"${text}"`}.`);
  }
  return value;
}

function parseLook(text) {
  const look = {};
  for (const pair of String(text).split(",").map(p => p.trim()).filter(Boolean)) {
    const eq = pair.indexOf("=");
    const key = eq < 0 ? pair : pair.slice(0, eq).trim(), value = eq < 0 ? "" : pair.slice(eq + 1).trim();
    if (key === "name") { look.name = value; continue; }
    const part = PARTS.find(p => p[0] === key);
    if (!part) throw new UsageError(`--look: there is no "${key}". Choose from ${PARTS.map(p => p[0]).join(", ")}, name.`);
    const ids = part[2].map(choice => choice[0]);
    if (!ids.includes(value)) throw new UsageError(`--look: ${key} cannot be "${value}". Choose from ${ids.join(", ")}.`);
    look[key] = value;
  }
  return look;
}

/**
 * Read the command line into settings. Throws UsageError, with a message that
 * says what to type instead, for anything it does not understand.
 * @param {string[]} argv arguments after the script name
 */
export function parseArgs(argv, previews = PREVIEWS) {
  const opt = { ...DEFAULTS, look: {}, poses: [] };
  // Asking for help beats any mistake beside it.
  const end = argv.indexOf("--");
  if (argv.slice(0, end < 0 ? argv.length : end).some(arg => ["-h", "-?", "-help", "--help"].includes(arg))) return { ...opt, help: true };
  const typed = [], named = [];
  const names = [...Object.keys(NUMBERS), ...TEXTS, ...FLAGS];
  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i]);
    if (arg === "--") { typed.push(...argv.slice(i + 1).map(String)); break; }
    if (!arg.startsWith("-") || arg === "-") { typed.push(arg); continue; }
    const eq = arg.indexOf("=");
    const name = arg.slice(arg.startsWith("--") ? 2 : 1, eq < 0 ? undefined : eq);
    if (!names.includes(name)) throw new UsageError(`Unknown option ${eq < 0 ? arg : arg.slice(0, eq)}.${hint(name, names.map(n => "--" + n))} Run with --help to see them all.`);
    if (FLAGS.includes(name)) {
      if (eq >= 0) throw new UsageError(`--${name} does not take a value.`);
      opt[name] = true;
      continue;
    }
    // A value is the rest of --name=value, or the next word. A negative number is a value, another option is not.
    const next = argv[i + 1] === undefined ? undefined : String(argv[i + 1]);
    const inline = eq >= 0;
    const value = inline ? arg.slice(eq + 1) : next !== undefined && !/^--?[a-z?]/i.test(next) ? next : undefined;
    if (!inline && value !== undefined) i++;
    if (name in NUMBERS) opt[name] = parseNumber(name, value);
    else if (value === undefined || value === "") throw new UsageError(`--${name} needs a value, e.g. ${name === "out" ? "--out dino.png" : "--look guy=dino,color=coral"}.`);
    else if (name === "look") opt.look = parseLook(value);
    else opt.out = value;
    named.push(name);
  }
  if (opt.list) return opt;

  if (opt.out && !/\.png$/i.test(opt.out)) throw new UsageError(`--out must name a .png file, got "${opt.out}".`);
  if (opt.icon && (opt.all || opt.raw || typed.length || named.some(name => name !== "out"))) throw new UsageError("--icon is always the same picture. The only option that goes with it is --out.");
  if (opt.icon) return opt;
  if (opt.all && typed.length) throw new UsageError("Give either --all or pose names, not both.");
  for (const pose of typed) {
    if (opt.raw) { opt.poses.push(pose); continue; }
    const found = matchPoses(pose, previews);
    if (!found.length) {
      const close = closestPoses(pose, previews);
      throw new UsageError(`Unknown pose "${pose}".${close.length ? ` Closest: ${close.join(", ")}.` : ""} Run with --list to see every pose.`);
    }
    for (const one of found) if (!opt.poses.includes(one)) opt.poses.push(one);
  }
  if (opt.all) opt.poses = previews.map(([pose]) => pose);
  if (!opt.poses.length && named.includes("look")) throw new UsageError("--look needs --all or pose names: each pet in the README picture has its own look.");
  return opt;
}

/** Settings -> what to draw and how to lay it out, without drawing anything yet. */
function plan(opt) {
  if (opt.icon) return { out: opt.out ? resolve(opt.out) : resolve(ROOT, ICON_FILE) };
  const lineup = opt.poses.length === 0;
  const jobs = lineup ? LINEUP : opt.poses.map(pose => [pose, opt.look]);
  const cols = opt.cols || (opt.frames > 1 ? opt.frames : lineup ? 4 : Math.min(6, jobs.length));
  const rows = Math.ceil((jobs.length * opt.frames) / cols);
  const width = cols * SCREEN.W * opt.scale + cols + 1, height = rows * SCREEN.H * opt.scale + rows + 1;
  if (width * height > MAX_PIXELS) {
    throw new UsageError(`That would be a ${width} x ${height} picture. Use a smaller --scale, fewer --frames or fewer poses.`);
  }
  // A name given with --out is relative to where the command was run; the default files live in the project.
  const out = opt.out ? resolve(opt.out) : resolve(ROOT, lineup ? LINEUP_FILE : SHEET_FILE);
  return { lineup, jobs, cols, out };
}

/**
 * Run the command line. Prints to the given streams and returns the exit code.
 * @param {string[]} argv arguments after the script name
 */
export function main(argv, { log = console.log, error = console.error } = {}) {
  let opt, todo;
  try {
    opt = parseArgs(argv);
    if (opt.help) { log(HELP); return 0; }
    if (opt.list) {
      const wide = Math.max(...PREVIEWS.map(([pose]) => pose.length));
      for (const [pose, label] of PREVIEWS) log(pose.padEnd(wide + 2) + label);
      return 0;
    }
    todo = plan(opt);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    error(err.message);
    return 2;
  }

  const { lineup, jobs, cols, out } = todo;
  try {
    const shown = relative(process.cwd(), out), where = shown && !shown.startsWith("..") ? shown : out;
    mkdirSync(dirname(out), { recursive: true });
    if (opt.icon) {
      const icon = renderIcon();
      writeFileSync(out, encodePng(icon.data, icon.width, icon.height));
      log(`Wrote ${where}  (${icon.width} x ${icon.height})  the plugin's icon`);
      return 0;
    }
    const cells = [];
    for (const [pose, look] of jobs) {
      for (let f = 0; f < opt.frames; f++) {
        cells.push(renderPose(pose, { look, mood: opt.mood, energy: opt.energy, now: opt.now + f * opt.step, since: opt.since + f * opt.step }));
      }
    }
    const sheet = contactSheet(cells, { cols, scale: opt.scale });
    writeFileSync(out, encodePng(sheet.data, sheet.width, sheet.height));
    log(`Wrote ${where}  (${sheet.width} x ${sheet.height}, ${cols} per row)${lineup ? "  the README picture" : ""}`);
    if (!lineup) jobs.forEach(([pose], k) => log(opt.frames > 1 ? `  row ${k + 1}: ${pose}` : `  ${Math.floor(k / cols) + 1},${(k % cols) + 1}: ${pose}`));
    return 0;
  } catch (err) {
    error(`Could not ${err.syscall ? "save" : "draw"} the picture: ${err.message}`);
    return 1;
  }
}

/** True when this file was run directly, not imported. Compares real paths, so a symlinked folder still counts. */
function runDirectly() {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (runDirectly()) process.exitCode = main(process.argv.slice(2));
