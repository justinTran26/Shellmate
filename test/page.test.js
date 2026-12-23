/** What can be checked of index.html and styles.css without a browser. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DETAIL_MAX, POP_OUT } from "../src/labels.js";
import { COLORS } from "../src/wardrobe.js";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const html = read("index.html"), css = read("styles.css"), main = read("src/main.js");

test("everything main.js looks up by id is on the page, once", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, "no id is used twice");
  const wanted = new Set([...main.matchAll(/\$\("([^"]+)"\)/g)].map(match => match[1]));
  for (const id of ["askTitle", "mates", "habitat"]) wanted.add(id);   // where keepFocus() can put the keyboard
  wanted.delete("v");   // "v" + id and "m" + id: the three bars
  wanted.delete("m");
  for (const id of wanted) assert.ok(ids.includes(id), id);
});

test("the pop-out button starts out saying what the labels say, and nothing reads the caption out twice", () => {
  const [, title, text] = /id="popOut"[^>]*title="([^"]+)">([^<]+)</.exec(html);
  assert.deepEqual([text, title], POP_OUT.out);
  assert.ok(!html.includes('aria-describedby="caption"'));
});

test("a menu's heading is big enough for a finger, and the top bar is as wide in live mode as on the dashboard", () => {
  const coarse = css.slice(css.indexOf("@media (pointer: coarse)"));
  assert.match(coarse.slice(0, coarse.indexOf("\n}\n")), /\.menu summary \{ padding-block: 12px; \}/);
  assert.match(css, /\.wrap:has\(#back:not\(\[hidden\]\)\), html\.live \.wrap \{ --top:/);
});

/** The contrast between two colours, as WCAG counts it. */
function contrast(a, b) {
  const [dark, light] = [a, b].map(hex => {
    const [red, green, blue] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }).sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}
const colour = name => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(css)[1];

test("text can be read: small print on every background it is on, and a button in every pet's colour", () => {
  for (const ground of ["bg", "panel", "well", "control"]) assert.ok(contrast(colour("muted"), colour(ground)) >= 4.5, "muted on " + ground);
  for (const ground of ["bg", "panel", "well", "control", "control-hover"]) assert.ok(contrast(colour("ink"), colour(ground)) >= 4.5, "ink on " + ground);
  for (const ground of ["bg", "panel"]) assert.ok(contrast(colour("error"), colour(ground)) >= 4.5, "error on " + ground);
  for (const [name, pet] of Object.entries(COLORS)) {
    assert.ok(contrast(colour("accent-ink"), pet) >= 4.5, "a button in " + name);
    for (const ground of ["bg", "panel"]) assert.ok(contrast(pet, colour(ground)) >= 3, "the focus ring in " + name + " on " + ground);
  }
});

test("on the dashboard there is room for the longest thing a pet can be working on", () => {
  const number = pattern => Number(pattern.exec(css)[1]);
  const inside = number(/\.mates li \{ width: (\d+)px/) - 2 * (number(/\.mate \{[^}]*padding: \d+px (\d+)px/) + number(/\.mate \{[^}]*border: (\d+)px/));
  const letters = Math.floor(inside / (number(/\.doing \{[^}]*font-size: (\d+)px/) * 0.61));   // the letters of a monospaced font are about this wide
  assert.ok(letters * number(/\.state, \.detail \{[^}]*line-clamp: (\d+)/) >= DETAIL_MAX, `${letters} letters on a line`);
});
