/**
 * Token counts for a running session. Hook posts say what the agent is doing
 * but not what it cost, so live mode reads that from the one place it is
 * written down: the `usage` numbers in the session's own transcript file,
 * whose path every hook post carries.
 *
 * It reads numbers and nothing else. A line is only parsed if it mentions
 * `"usage"`, and only its token counts are kept; no text from the transcript
 * is stored, logged or passed on. It reads only what was added since last
 * time, and only files that are Claude Code transcripts: a `.jsonl` file
 * under the Claude Code folder (`~/.claude`, or `CLAUDE_CONFIG_DIR`).
 */
import { open, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, sep } from "node:path";
import { inContext, spent } from "../src/parser.js";

/** A transcript larger than this is not read (the page's own limit for a replay). */
export const MAX_TRANSCRIPT_BYTES = 256 * 1024 * 1024;
const CHUNK = 1024 * 1024;
/** Replies remembered so that a repeated usage line is not counted twice. Repeats are adjacent, so few are needed. */
const REMEMBER = 64;

export const claudeDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");

/**
 * Add the usage on some transcript lines to a running tally.
 * @param {{ replies: Map, spent: number, context: number }} tally changed in place
 * @param {string[]} lines whole JSONL lines
 */
export function tallyLines(tally, lines) {
  for (const line of lines) {
    if (!line.includes("\"usage\"")) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    const msg = o && o.type === "assistant" && !o.isApiErrorMessage && o.message;
    const usage = msg && typeof msg === "object" && msg.usage;
    if (!usage || typeof usage !== "object") continue;
    // The lines of one reply repeat its usage, and the early ones can carry a partial count: the largest is the reply's.
    const key = msg.id || Symbol("reply"), before = tally.replies.get(key);
    const now = spent(usage);
    if (before !== undefined && now <= before) continue;
    tally.spent += now - (before || 0);
    tally.replies.delete(key);
    tally.replies.set(key, now);
    if (tally.replies.size > REMEMBER) tally.replies.delete(tally.replies.keys().next().value);
    if (!o.isSidechain) tally.context = inContext(usage);
  }
}

/**
 * @param {{ root?: string }} [options] root: the only folder transcripts are read from
 * @returns {{ read(path: string): Promise<{ spent: number, context: number } | null>, forget(path?: string): void }}
 *   read: the session's totals so far (tokens spent, tokens in context after the latest reply),
 *   or null when the file is not a transcript this may read. forget: drop the tally of one transcript, or every one.
 */
export function createUsageReader({ root = claudeDir() } = {}) {
  const files = new Map();   // the path as it was given -> its tally, and the real file it was made from
  let realRoot;

  async function allowed(path) {
    if (typeof path !== "string" || !isAbsolute(path) || !path.endsWith(".jsonl")) return null;
    try {
      realRoot ??= await realpath(root);
      const real = await realpath(path);
      return real.startsWith(realRoot + sep) ? real : null;
    } catch { return null; }
  }

  return {
    async read(path) {
      const real = await allowed(path);
      if (!real) return null;
      let file;
      try { file = await open(real, "r"); } catch { return null; }
      try {
        const { size } = await file.stat();
        if (size > MAX_TRANSCRIPT_BYTES) return null;
        let state = files.get(path);
        if (!state || state.real !== real || size < state.offset) {   // a new file, or one that was rewritten: count again from the top
          state = { real, offset: 0, rest: "", decoder: new TextDecoder(), replies: new Map(), spent: 0, context: 0 };
          files.set(path, state);
        }
        const buffer = Buffer.alloc(Math.min(CHUNK, Math.max(1, size - state.offset)));
        while (state.offset < size) {
          const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, size - state.offset), state.offset);
          if (!bytesRead) break;
          state.offset += bytesRead;
          const lines = (state.rest + state.decoder.decode(buffer.subarray(0, bytesRead), { stream: true })).split("\n");
          state.rest = lines.pop();   // a line still being written is kept for next time
          tallyLines(state, lines);
        }
        return { spent: state.spent, context: state.context };
      } catch {
        return null;
      } finally {
        await file.close();
      }
    },
    forget(path) { if (path === undefined) files.clear(); else files.delete(path); },
  };
}
