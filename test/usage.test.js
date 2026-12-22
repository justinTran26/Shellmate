import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createUsageReader, tallyLines } from "../scripts/usage.js";

/** One line of a transcript: a reply with its usage. Hand-written; nothing here comes from a real session. */
const reply = (id, usage, extra = {}) => JSON.stringify({ type: "assistant", message: { id, role: "assistant", content: [{ type: "text", text: "ok" }], usage }, ...extra });
const usage = (input, cacheRead, cacheWrite, output) => ({ input_tokens: input, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheWrite, output_tokens: output });
const tally = () => ({ replies: new Map(), spent: 0, context: 0 });

test("a reply's tokens are counted once, at their largest, and cache reads are not spent again", () => {
  const t = tally();
  tallyLines(t, [
    reply("m1", usage(100, 0, 1000, 5)),        // the first line of a reply can carry a partial count
    reply("m1", usage(100, 0, 1000, 50)),
    reply("m1", usage(100, 0, 1000, 50)),       // and later lines repeat it
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: "this mentions \"usage\" but is not a reply" }] } }),
    reply("m2", usage(10, 1100, 200, 30)),
  ]);
  assert.equal(t.spent, (100 + 1000 + 50) + (10 + 200 + 30));
  assert.equal(t.context, 10 + 1100 + 200, "what the latest reply had in view");
});

test("lines that are not usage are skipped without being read, and bad ones without complaint", () => {
  const t = tally();
  tallyLines(t, ["", "{ not json \"usage\"", JSON.stringify({ type: "user", message: { content: "hello" } }), JSON.stringify({ type: "assistant", message: { usage: null } }),
    JSON.stringify({ type: "assistant", isApiErrorMessage: true, message: { id: "e1", usage: usage(5, 0, 0, 5) } }), "[1, \"usage\"]", "null \"usage\""]);
  assert.deepEqual({ spent: t.spent, context: t.context }, { spent: 0, context: 0 });
  // A helper's reply is spent, but it is not the main conversation's context.
  tallyLines(t, [reply("h1", usage(40, 0, 0, 10), { isSidechain: true })]);
  assert.deepEqual({ spent: t.spent, context: t.context }, { spent: 50, context: 0 });
});

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), "shellmate-usage-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "claude");
  mkdirSync(join(root, "projects", "demo"), { recursive: true });
  return { dir, root, file: join(root, "projects", "demo", "s1.jsonl") };
}

test("a transcript is read as it grows: only what was added, and a half-written line waits", async t => {
  const { root, file } = sandbox(t);
  const reader = createUsageReader({ root });
  writeFileSync(file, reply("m1", usage(100, 0, 0, 20)) + "\n");
  assert.deepEqual(await reader.read(file), { spent: 120, context: 100 });
  assert.deepEqual(await reader.read(file), { spent: 120, context: 100 }, "nothing new, nothing added");
  const next = reply("m2", usage(5, 100, 20, 40));
  appendFileSync(file, next.slice(0, 30));
  assert.deepEqual(await reader.read(file), { spent: 120, context: 100 }, "the line is not finished");
  appendFileSync(file, next.slice(30) + "\n");
  assert.deepEqual(await reader.read(file), { spent: 120 + 65, context: 125 });
  // Rewritten shorter (a new file under the old name): counted again from the top.
  writeFileSync(file, reply("m9", usage(1, 0, 0, 1)) + "\n");
  assert.deepEqual(await reader.read(file), { spent: 2, context: 1 });
  reader.forget();
  assert.deepEqual(await reader.read(file), { spent: 2, context: 1 });
});

test("only transcripts under the Claude Code folder are ever opened", async t => {
  const { dir, root, file } = sandbox(t);
  const reader = createUsageReader({ root });
  writeFileSync(file, reply("m1", usage(1, 0, 0, 1)) + "\n");
  const outside = join(dir, "elsewhere.jsonl"), notes = join(root, "projects", "demo", "notes.txt");
  writeFileSync(outside, reply("m1", usage(1000, 0, 0, 1000)) + "\n");
  writeFileSync(notes, reply("m1", usage(1000, 0, 0, 1000)) + "\n");
  for (const path of [outside, notes, join(root, "projects", "demo", "missing.jsonl"), join(root, "projects", "demo", "..", "..", "..", "elsewhere.jsonl"),
    "projects/demo/s1.jsonl", "", null, undefined, 7, {}, join(root, "projects", "demo")]) {
    assert.equal(await reader.read(path), null, String(path));
  }
  try {
    symlinkSync(outside, join(root, "projects", "demo", "link.jsonl"));
    assert.equal(await reader.read(join(root, "projects", "demo", "link.jsonl")), null, "a link out of the folder is not followed");
  } catch (err) {
    if (err.code !== "EPERM") throw err;   // cannot make links here; the rest still holds
  }
  assert.deepEqual(await reader.read(file), { spent: 2, context: 1 });
  assert.equal(await createUsageReader({ root: join(dir, "no-such-folder") }).read(file), null);
});
