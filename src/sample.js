/**
 * The built-in demo: a short bug-fix session that visits every pet state.
 * It is paced to be watched: each thing the pet does is held for a second or
 * more (most for three), with a breath of thinking in between. Times are replay
 * time, written out by hand; this timeline does not go through finalize().
 */
export function sampleSession() {
  const ev = [];
  let t = 0;
  const s = (dt, e) => { t += dt; ev.push({ t, ...e }); };
  const run = (wait, tool, target, tokens, ctx, dur, ok = true, extra = {}) => {
    s(wait, { type: "tool_start", tool, target, tokens, contextUsed: ctx, ...extra });
    s(dur, { type: "tool_end", tool, target, ok });
  };
  const say = (wait, out, extra = {}) => s(wait, { type: "assistant_text", out, tokens: out, ...extra });

  s(2500, { type: "session_start" });
  s(1500, { type: "prompt" });
  say(2600, 24);                                              // "I'll take a look"
  run(1300, "TodoWrite", "", 600, 0.02, 2600);
  run(1600, "Read", "src/cart.js", 14000, 0.08, 3400);
  run(1600, "Grep", "applyDiscount", 5400, 0.11, 3200);
  run(4000, "Edit", "src/discount.js", 10800, 0.18, 3600, true, { real: 14000 });     // pieces it together first
  run(1600, "Bash", "npm test", 3600, 0.22, 3600, false);     // the tests fail
  // Stuck: the same file, three times, nothing changed.
  run(4200, "Read", "src/discount.js", 7200, 0.27, 1800, true, { real: 32000 });
  run(1200, "Read", "src/discount.js", 4800, 0.30, 1800);
  run(1200, "Read", "src/discount.js", 4800, 0.33, 2400);
  run(1200, "WebSearch", "js floating point rounding", 4200, 0.36, 3400);
  say(1400, 220);                                             // explains what it found
  run(1800, "Agent", "check edge cases", 9000, 0.40, 4200);
  run(3200, "Edit", "src/discount.js", 13200, 0.46, 3400, true, { real: 45000 });   // a long, hard think before the fix
  s(1200, { type: "waiting", tool: "Bash", target: "npm test" });                     // may I run the tests?
  run(4500, "Bash", "npm test", 3000, 0.50, 3600);            // they pass
  say(4000, 300, { final: true, contextUsed: 0.53 });         // reports back
  s(300, { type: "turn_end", helpers: 2 });                   // two helpers are still tidying up in the background
  s(6000, { type: "helpers", count: 0 });                     // and now they are done too
  s(7500, { type: "prompt" });                                // you were away for a bit
  run(2200, "Write", "README.md", 15600, 0.60, 3600);
  s(1200, { type: "error" });
  s(4500, { type: "prompt" });
  s(2000, { type: "compact", contextUsed: 0.25 });            // context squeezed down: the belly shrinks
  run(1800, "Bash", "npm test", 4200, 0.30, 3200);
  say(4000, 120, { final: true });
  s(300, { type: "turn_end" });
  s(3000, { type: "session_end" });
  return ev;
}
