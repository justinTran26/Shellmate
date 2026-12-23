import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { PREVIEWS } from "../src/labels.js";
import { ICON, SCREEN } from "../src/render.js";
import { HELP, UsageError, contactSheet, encodePng, main, matchPoses, parseArgs, pixelCanvas, renderIcon, renderPose } from "../scripts/shots.js";

const SCRIPT = fileURLToPath(new URL("../scripts/shots.js", import.meta.url));
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** A made-up Preview menu, so these tests do not depend on which poses exist today. */
const MENU = [["egg::egg", "Egg: egg"], ["idle::calm", "Thinking: calm"], ["idle::restless", "Thinking: restless"],
  ["working:Bash:run", "Bash: run"], ["working:Bash:test", "Bash: test"], ["working:Todo:checklist", "To-do list: checklist"],
  ["sad::wince", "Oops: wince"], ["sad::crushed", "Oops: crushed"]];

/** Run main() and collect what it prints. */
function run(...argv) {
  const out = [], err = [];
  const code = main(argv, { log: line => out.push(line), error: line => err.push(line) });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("pixelCanvas fills rectangles, clips at the edges and rejects colours it cannot read", () => {
  const { ctx, data } = pixelCanvas(4, 2);
  ctx.fillStyle = "#f80";
  ctx.fillRect(2, -5, 10, 6);
  assert.deepEqual([...data.subarray(0, 4)], [0, 0, 0, 0]);
  assert.deepEqual([...data.subarray(8, 12)], [255, 136, 0, 255]);
  assert.deepEqual([...data.subarray(28, 32)], [0, 0, 0, 0], "row 1 was outside the rectangle");
  ctx.fillStyle = "#102030";
  ctx.fillRect(0, 1, 1, 1);
  assert.deepEqual([...data.subarray(16, 20)], [16, 32, 48, 255]);
  assert.throws(() => { ctx.fillStyle = "rgb(1,2,3)"; });
  ctx.clearRect();
  assert.equal(data.some(Boolean), false);
});

test("encodePng writes a file other programs can read back", () => {
  const { ctx, data } = pixelCanvas(3, 2);
  ctx.fillStyle = "#ff0000"; ctx.fillRect(0, 0, 3, 2);
  const png = encodePng(data, 3, 2);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.toString("ascii", 12, 16), "IHDR");
  assert.equal(png.readUInt32BE(16), 3);
  assert.equal(png.readUInt32BE(20), 2);
  const idat = png.indexOf("IDAT"), size = png.readUInt32BE(idat - 4);
  const rows = inflateSync(png.subarray(idat + 4, idat + 4 + size));
  assert.equal(rows.length, 2 * (3 * 4 + 1));
  assert.deepEqual([...rows.subarray(0, 5)], [0, 255, 0, 0, 255], "filter byte, then the first red pixel");
  assert.equal(png.toString("ascii", png.length - 8, png.length - 4), "IEND");
});

test("a pose renders to a full screen, and a sheet scales it up crisply", () => {
  const cell = renderPose("idle::calm");
  assert.equal(cell.data.length, SCREEN.W * SCREEN.H * 4);
  assert.ok(new Set(cell.data).size > 4, "something was drawn");
  const sheet = contactSheet([cell, cell, cell], { cols: 2, scale: 3, gap: 1 });
  assert.equal(sheet.width, 2 * SCREEN.W * 3 + 3);
  assert.equal(sheet.height, 2 * SCREEN.H * 3 + 3);
  const at = (x, y) => [...sheet.data.subarray((y * sheet.width + x) * 4, (y * sheet.width + x) * 4 + 4)];
  assert.deepEqual(at(1, 1), [...cell.data.subarray(0, 4)]);
  assert.deepEqual(at(3, 3), [...cell.data.subarray(0, 4)], "one source pixel covers a 3x3 block");
  assert.deepEqual(at(0, 0), [255, 255, 255, 255], "the gap between cells is white");
});

test("a pose can be named in full, in part, or as the Preview menu shows it", () => {
  assert.deepEqual(matchPoses("sad::crushed", MENU), ["sad::crushed"]);
  assert.deepEqual(matchPoses("SAD::Crushed", MENU), ["sad::crushed"], "case does not matter");
  assert.deepEqual(matchPoses("sad:crushed", MENU), ["sad::crushed"], "one colon will do");
  assert.deepEqual(matchPoses("sad", MENU), ["sad::wince", "sad::crushed"], "a state is all its versions");
  assert.deepEqual(matchPoses("working", MENU), ["working:Bash:run", "working:Bash:test", "working:Todo:checklist"]);
  assert.deepEqual(matchPoses("working:Bash", MENU), ["working:Bash:run", "working:Bash:test"]);
  assert.deepEqual(matchPoses("bash", MENU), ["working:Bash:run", "working:Bash:test"], "a tool needs no working: in front");
  assert.deepEqual(matchPoses("Bash:test", MENU), ["working:Bash:test"]);
  assert.deepEqual(matchPoses("thinking", MENU), ["idle::calm", "idle::restless"], "the menu's own word for idle");
  assert.deepEqual(matchPoses("Oops: crushed", MENU), ["sad::crushed"]);
  assert.deepEqual(matchPoses("to-do list", MENU), ["working:Todo:checklist"]);
  for (const nothing of ["", ":", "sa", "sad::crush", "crushed", "bash:deploy", "working:sad"]) {
    assert.deepEqual(matchPoses(nothing, MENU), [], JSON.stringify(nothing));
  }
  for (const [pose] of PREVIEWS) assert.deepEqual(matchPoses(pose), [pose], "every real pose names itself");
});

test("the command line is read into settings", () => {
  const plain = parseArgs([], MENU);
  assert.deepEqual([plain.scale, plain.frames, plain.step, plain.now, plain.since, plain.mood, plain.energy], [4, 1, 150, 2300, 3000, 1, 1]);
  assert.deepEqual(plain.poses, [], "nothing named means the README picture");
  const opt = parseArgs(["--scale", "2", "--frames=3", "-cols", "5", "--step", "0", "--mood", "0.25", "--look", "guy=dino, color=coral,name=Dot",
    "--out", "x.PNG", "sad", "bash:test", "sad::wince"], MENU);
  assert.deepEqual([opt.scale, opt.frames, opt.cols, opt.step, opt.mood, opt.out], [2, 3, 5, 0, 0.25, "x.PNG"]);
  assert.deepEqual(opt.look, { guy: "dino", color: "coral", name: "Dot" });
  assert.deepEqual(opt.poses, ["sad::wince", "sad::crushed", "working:Bash:test"], "in the order asked for, each once");
  assert.deepEqual(parseArgs(["--all"], MENU).poses, MENU.map(([pose]) => pose));
  assert.deepEqual(parseArgs(["--raw", "idle::brand-new"], MENU).poses, ["idle::brand-new"], "--raw skips the check");
  assert.deepEqual(parseArgs(["--", "sad::wince"], MENU).poses, ["sad::wince"]);
  assert.equal(parseArgs(["--help"], MENU).help, true);
  assert.equal(parseArgs(["-h"], MENU).help, true);
  assert.equal(parseArgs(["sad", "--scale", "99", "--help", "--bogus"], MENU).help, true, "asking for help beats any mistake beside it");
  assert.equal(parseArgs(["--list"], MENU).list, true);
});

test("a command line it cannot read is refused with advice, never guessed at", () => {
  const refused = [
    [["--bogus"], /Unknown option --bogus\..*--help/],
    [["--scal", "3"], /Unknown option --scal\. Did you mean --scale\?/],
    [["--scale"], /--scale .* whole number from 1 to 16, got nothing/],
    [["--scale", "--all"], /--scale .* got nothing/],
    [["--scale", "0"], /whole number from 1 to 16, got "0"/],
    [["--scale", "2.5"], /whole number from 1 to 16, got "2.5"/],
    [["--scale", "big"], /got "big"/],
    [["--scale="], /got ""/],
    [["--frames", "65"], /from 1 to 64/],
    [["--cols", "0"], /from 1 to 64/],
    [["--step", "-5"], /a number from 0 to 60000, got "-5"/],
    [["--now", "NaN"], /--now/],
    [["--since", "Infinity"], /--since/],
    [["--mood", "2"], /from 0 to 1/],
    [["--energy", "-0.1"], /from 0 to 1/],
    [["--out"], /--out needs a value/],
    [["--out", "notes.txt", "sad"], /--out must name a \.png file, got "notes\.txt"/],
    [["--look"], /--look needs a value/],
    [["--look", "colour=coral", "sad"], /there is no "colour"\. Choose from guy, color, eyes, hat, name/],
    [["--look", "color=pink", "sad"], /color cannot be "pink"\. Choose from silver, /],
    [["--look", "hat", "sad"], /hat cannot be ""/],
    [["--look", "guy=dino"], /--look needs --all or pose names/],
    [["--all", "sad"], /either --all or pose names/],
    [["--icon", "sad"], /--icon is always the same picture\. .* --out/],
    [["--icon", "--look", "guy=cat"], /--icon is always the same picture/],
    [["--all=yes"], /--all does not take a value/],
    [["nonsense"], /Unknown pose "nonsense"\. Run with --list/],
    [["sad::crushd"], /Unknown pose "sad::crushd"\. Closest: sad::crushed, sad::wince\. Run with --list/],
    [["sad", "idle::clam"], /Unknown pose "idle::clam"\. Closest: idle::calm, idle::restless\./],
  ];
  for (const [argv, message] of refused) {
    assert.throws(() => parseArgs(argv, MENU), err => err instanceof UsageError && message.test(err.message), argv.join(" "));
  }
});

test("--help and --list print and stop; mistakes print one line and exit 2", () => {
  const help = run("--help");
  assert.deepEqual([help.code, help.err], [0, ""]);
  assert.equal(help.out, HELP);
  for (const word of ["--out", "--scale", "--cols", "--frames", "--step", "--now", "--since", "--look", "--mood", "--energy",
    "--all", "--icon", "--list", "--raw", "--help", "Exit codes"]) assert.ok(HELP.includes(word), "help mentions " + word);
  assert.equal(run("sad", "--scale", "99", "-h").out, HELP);

  const list = run("--list");
  assert.equal(list.code, 0);
  assert.deepEqual(list.out.split("\n").map(line => line.split(/\s+/)[0]), PREVIEWS.map(([pose]) => pose));

  const bad = run("--scale", "huge");
  assert.equal(bad.code, 2);
  assert.equal(bad.out, "");
  assert.match(bad.err, /^--scale .* got "huge"\.$/);
  const vast = run("--all", "--scale", "16", "--frames", "64");
  assert.equal(vast.code, 2);
  assert.match(vast.err, /^That would be a \d+ x \d+ picture\./);
});

test("it writes the picture it was asked for, and says where", t => {
  const dir = mkdtempSync(join(tmpdir(), "shellmate-shots-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "deeper", "two.png");
  const done = run("--out", file, "--scale", "2", "--frames", "3", "idle::calm", "sad::wince");
  assert.deepEqual([done.code, done.err], [0, ""]);
  assert.match(done.out, /^Wrote .*two\.png {2}\(\d+ x \d+, 3 per row\)\n {2}row 1: idle::calm\n {2}row 2: sad::wince$/);
  const png = readFileSync(file);
  assert.deepEqual([...png.subarray(0, 8)], PNG_SIGNATURE);
  assert.equal(png.readUInt32BE(16), 3 * SCREEN.W * 2 + 4, "three frames across");
  assert.equal(png.readUInt32BE(20), 2 * SCREEN.H * 2 + 3, "two poses down");

  const blocked = run("--out", join(file, "inside-a-file.png"), "idle::calm");
  assert.equal(blocked.code, 1);
  assert.match(blocked.err, /^Could not save the picture: /);
});

/** The pixels of a PNG that encodePng wrote. */
function readBack(png) {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), idat = png.indexOf("IDAT"), row = width * 4 + 1;
  const rows = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4))), data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) rows.copy(data, y * width * 4, y * row + 1, (y + 1) * row);
  return { width, height, data };
}

test("the plugin's icon is one the plugin directory takes, and is drawn as he looks today", t => {
  const file = fileURLToPath(new URL("../.claude-plugin/icon.png", import.meta.url)), png = readFileSync(file), icon = readBack(png);
  assert.ok(icon.width === icon.height && icon.width >= 512 && icon.width <= 2048 && icon.width % ICON.W === 0, `${icon.width} x ${icon.height}`);
  assert.ok(png.length < 2_000_000);
  assert.ok(icon.data.equals(Buffer.from(renderIcon().data)), "his looks have changed: npm run shots -- --icon");

  const dir = mkdtempSync(join(tmpdir(), "shellmate-icon-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const done = run("--icon", "--out", join(dir, "icon.png"));
  assert.deepEqual([done.code, done.err], [0, ""]);
  assert.match(done.out, /^Wrote .*icon\.png {2}\(1008 x 1008\) {2}the plugin's icon$/);
  assert.ok(readBack(readFileSync(join(dir, "icon.png"))).data.equals(icon.data));
});

test("run as a script, it sets the exit code and keeps errors off standard output", t => {
  const dir = mkdtempSync(join(tmpdir(), "shellmate-shots-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: "utf8" });
  const help = cli("--help");
  assert.deepEqual([help.status, help.stderr], [0, ""]);
  assert.match(help.stdout, /^Draw the pet to a PNG/);
  const bad = cli("--frames", "many");
  assert.deepEqual([bad.status, bad.stdout], [2, ""]);
  assert.match(bad.stderr, /--frames .* got "many"/);
  assert.ok(!bad.stderr.includes("    at "), "no stack trace");
  const ok = cli("--out", "here.png", "egg");
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^Wrote here\.png /, "a name given with --out is relative to where the command was run");
  assert.ok(existsSync(join(dir, "here.png")));
});
