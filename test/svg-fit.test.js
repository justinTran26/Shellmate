/** Draws every animation for every guy, which is a lot of drawing: each guy gets a thread of his own. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { PARTS, normalizeAppearance } from "../src/appearance.js";
import { TOOL_VARIANTS, VARIANTS } from "../src/direct.js";
import { lengthOf } from "../src/stage.js";
import { MELT_ROOM, SVG_MAX, animatedSvg, frameAt } from "../src/svg.js";

/** Every picture of one guy, as [which, characters, and how many the last thing in it takes when it stands still]. */
function measure(guy) {
  const base = { tool: "", settled: false, hatching: false, babies: 0, mood: 1, energy: 1 }, look = normalizeAppearance({ guy, hat: "cowboy", eyes: "glasses", color: "violet" });
  const scenes = [
    ...Object.entries(VARIANTS).flatMap(([state, list]) => list.map(variant => ({ ...base, state, variant }))),
    ...Object.entries(TOOL_VARIANTS).flatMap(([tool, list]) => list.map(variant => ({ ...base, state: "working", tool, variant }))),
    { ...base, state: "working", tool: "Other", variant: "busy" },
  ];
  const found = [];
  for (const scene of scenes) for (const extra of [{}, { settled: true }, { babies: 1 }, { stuffed: true, wear: "festive" }]) {
    if (extra.settled && scene.state !== "egg" && !lengthOf({ ...scene, act: scene }).once) continue;   // a loop never settles: the same picture again
    const svg = animatedSvg({ ...scene, ...extra }, look);
    found.push([[guy, scene.state, scene.tool, scene.variant, ...Object.keys(extra)].join(" "), svg.length, frameAt(svg, 700).length]);
  }
  return found;
}

if (!isMainThread) parentPort.postMessage(measure(workerData));
else {
  test("every animation, for every guy, fits in a panel, with a helper about as well, and with room for the one before to melt away", async () => {
    const found = (await Promise.all(PARTS[0][2].map(([guy]) => new Promise((resolve, reject) => {
      new Worker(new URL(import.meta.url), { workerData: guy }).once("message", resolve).once("error", reject);
    })))).flat().sort((a, b) => b[1] - a[1]);
    assert.ok(found.length > 300);
    assert.ok(found[0][1] <= SVG_MAX - MELT_ROOM, `${found[0][0]}: ${found[0][1]}`);
    const [which, , still] = found.reduce((most, one) => (one[2] > most[2] ? one : most));
    assert.ok(still + 500 <= MELT_ROOM, `${which} standing still: ${still}`);   // 500: what goes around it
  });
}
