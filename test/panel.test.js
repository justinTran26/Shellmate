import assert from "node:assert/strict";
import { test } from "node:test";
import { GOODBYES, birthdayNote } from "../src/labels.js";
import { PanelPet, goodbye } from "../src/panel.js";
import { EGG_MS } from "../src/svg.js";

function setup() {
  const clock = { ms: 1_000_000 }, pet = new PanelPet({ now: () => clock.ms });
  /** Let time pass as the panel does, looking a few times a second, and say what is on at the end. */
  const after = ms => { let scene; for (const end = clock.ms + ms; clock.ms < end;) { clock.ms += Math.min(250, end - clock.ms); scene = pet.scene(); } return scene; };
  const hear = (hook_event_name, more = {}) => pet.hear({ hook_event_name, ...more });
  const call = { tool_name: "Bash", tool_input: { command: "npm test" }, tool_use_id: "a" };
  return { pet, after, hear, call };
}

test("an egg hatches at the first prompt, and acts out the turn", () => {
  const { pet, after, hear, call } = setup();
  assert.equal(pet.scene().state, "egg");
  hear("UserPromptSubmit", { prompt: "hi" });
  const born = pet.scene();
  assert.deepEqual([born.state, born.variant, born.hatching], ["idle", "pondering", true]);
  assert.equal(after(1000).hatching, false);
  hear("PreToolUse", call);
  const working = after(1600);
  assert.deepEqual([working.state, working.variant, working.label], ["working", "test", "Running the tests"]);
  hear("PostToolUse", { ...call, tool_response: { stdout: "ok", stderr: "" } });
  assert.equal(after(2500).state, "party");
});

test("a permission request is shown as needing you, and says what for", () => {
  const { after, hear, call } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("PreToolUse", call); hear("PermissionRequest", call);
  const scene = after(3000);
  assert.equal(scene.state, "waiting");
  assert.equal(scene.needsYou, true);
  assert.equal(scene.detail, "Wants your OK to run a command");
});

test("an error that ends the turn needs you too, and says what it was, until you write again", () => {
  const { after, hear } = setup();
  for (const [error, label, detail] of [["rate_limit", "Stopped: rate limit", "It hit a rate limit. Write here to go on"], ["server_error", "Stopped: API error", "An error ended the turn. Write here to go on"]]) {
    hear("UserPromptSubmit"); after(3000);
    assert.equal(after(1).needsYou, false);
    hear("StopFailure", { error });
    const scene = after(5000);
    assert.deepEqual([scene.state, scene.needsYou, scene.label, scene.detail], ["sick", true, label, detail]);
  }
  hear("UserPromptSubmit");
  assert.equal(after(5000).needsYou, false);
});

test("he says when his picture will change by itself, and looked at then it does", () => {
  const { pet, after, hear, call } = setup();
  hear("UserPromptSubmit"); after(3000);
  assert.equal(pet.left, Infinity, "he thinks for as long as nothing happens");
  hear("PreToolUse", call);
  let scene = pet.scene();
  assert.equal(scene.state, "idle", "a round of thinking is finished first");
  assert.ok(pet.left > 0 && pet.left <= 1500, String(pet.left));
  scene = after(pet.left - 1);
  assert.equal(scene.state, "idle");
  scene = after(pet.left);
  assert.deepEqual([scene.state, scene.from], ["working", 0], "not a moment later, and from the beginning");
});

test("a picture that changes in the middle of an animation goes on from there, and a new animation starts at its beginning", () => {
  const { after, hear, call } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("PreToolUse", call);
  const began = after(3000);
  assert.equal(began.state, "working");
  assert.ok(began.from < 300, `just begun: ${began.from}`);
  assert.deepEqual(after(1500), began, "nothing changes while he goes on with it");
  hear("PreToolUse", { tool_name: "Agent", tool_input: { description: "look" }, tool_use_id: "b" }); hear("SubagentStart", { agent_id: "x", agent_type: "Explore" });
  const next = after(5000);
  assert.ok(next.take > began.take);
});

test("he is seen at every step, also one that is over in a blink", () => {
  for (let gap = 1500; gap <= 6000; gap += 250) {
    const { pet, after, hear } = setup(), seen = new Set(), look = ms => { for (; ms > 0; ms -= 250) { after(250); seen.add(pet.scene().detail); } };
    hear("UserPromptSubmit", { prompt: "hi" }); after(3000);
    for (let n = 0; n < 6; n++) {
      const step = { tool_name: n % 2 ? "Edit" : "Read", tool_input: { file_path: `/x/${n}.js` }, tool_use_id: "u" + n };
      hear("PreToolUse", step); after(10); hear("PostToolUse", { ...step, tool_response: {} });
      look(gap);
    }
    look(3000);
    for (let n = 0; n < 6; n++) assert.ok([...seen].some(detail => detail.endsWith(`${n}.js`)), `step ${n} of six, ${gap} ms apart`);
  }
});

test("the same short animation twice in a row is shown twice", () => {
  const { after, hear } = setup(), takes = new Set();
  hear("UserPromptSubmit"); after(3000);
  for (let i = 0; i < 2; i++) {
    const call = { tool_name: "Read", tool_input: { file_path: `a${i}.js` }, tool_use_id: "r" + i };
    hear("PreToolUse", call); hear("PostToolUseFailure", { ...call, error: "no such file" });
    for (let n = 0; n < 12; n++) { const scene = after(250); if (scene.state === "sad") takes.add(scene.take); }
  }
  assert.ok(takes.size >= 2, [...takes].join());
});

test("once you have said yes he gets to work, however long the command takes", () => {
  const { pet, after, hear, call } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("PreToolUse", call); hear("PermissionRequest", call); after(3000);
  pet.allowed(call.tool_use_id);
  const scene = after(60000);
  assert.deepEqual([scene.state, scene.needsYou], ["working", false]);
});

test("a request in the middle of going in circles is still shown as needing you", () => {
  const { pet, after, hear, call } = setup();
  hear("UserPromptSubmit");
  const again = id => { const one = { ...call, tool_input: { command: "curl x" }, tool_use_id: id }; hear("PreToolUse", one); return one; };
  for (const id of ["a", "b"]) { hear("PostToolUse", { ...again(id), tool_response: { stdout: "same", stderr: "" } }); after(3000); }
  hear("PermissionRequest", again("c"));
  const asking = after(5000);
  assert.deepEqual([asking.state, asking.needsYou], ["waiting", true]);
  pet.allowed("c");
  assert.equal(after(5000).state, "dizzy", "and dizzy once it is answered");
});

test("with helpers still at work after his turn he swarms, stays busy, and is done when they are", () => {
  const { pet, after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", { background_tasks: [{ id: "a", type: "subagent" }, { id: "b", type: "subagent" }] });
  const scene = after(4000);
  assert.deepEqual([scene.state, scene.variant, scene.label, scene.detail, scene.babies], ["swarming", "buzz", "Swarming", "2 helpers still at work", 2]);
  assert.equal(pet.isBusy, true, "the other chats see him at work, and he does not go home");
  hear("SubagentStop", { agent_id: "a" });
  assert.equal(after(2000).detail, "1 helper still at work");
  hear("SubagentStop", { agent_id: "b" });
  const done = after(600000);
  assert.deepEqual([done.state, done.label, pet.isBusy], ["asleep", "Done", false]);

  // One that is silent for an hour is still at work, until it is said to be over.
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", { background_tasks: [{ id: "c", type: "subagent" }] });
  assert.deepEqual([after(3600000).state, pet.isBusy], ["swarming", true]);
  hear("TaskOver", { task_id: "c" });
  assert.deepEqual([after(60000).label, pet.isBusy], ["Done", false]);
});

test("brought in mid-turn, he starts as an egg and then joins in", () => {
  const { pet, after, hear } = setup();
  hear("UserPromptSubmit");
  pet.lay();
  assert.equal(after(1000).state, "egg");
  pet.hatch();
  assert.equal(after(500).label, "Thinking");
});

test("whoever comes in the middle of a command joins in with it, and with what comes after", () => {
  for (const ms of [0, EGG_MS]) {
    const { pet, after, hear, call } = setup();
    hear("UserPromptSubmit"); after(3000);
    hear("PreToolUse", call); after(3000);
    pet.lay(ms);
    if (!ms) pet.hatch();
    const scene = after(EGG_MS + 2500);
    assert.deepEqual([scene.state, scene.label], ["working", "Running the tests"], `egg for ${ms} ms`);
    hear("PostToolUse", { ...call, tool_response: { stdout: "ok", stderr: "" } });
    assert.equal(after(2500).state, "party");
  }
});

test("a session that is over sleeps, but one that goes on with another conversation is an egg again", () => {
  for (const [reason, state] of [["clear", "egg"], ["resume", "egg"], ["other", "party"]]) {
    const { after, hear } = setup();
    hear("UserPromptSubmit"); after(3000); hear("Stop"); after(3000);
    hear("SessionEnd", { reason });
    assert.equal(after(1500).state, state, reason);
  }
});

test("with no turn going on he hatches all the same, and stands ready until something happens", () => {
  const { pet, after, hear } = setup();
  pet.hatch();
  assert.equal(pet.scene().hatching, true);
  const ready = after(2000);
  assert.deepEqual([ready.variant, ready.label], ["still", "Ready"]);
  assert.doesNotMatch(after(60000).detail, /turn/);
  hear("UserPromptSubmit");
  assert.equal(after(3000).label, "Thinking");
});

test("one you have just designed cracks his egg first, and comes out by himself", () => {
  const { pet, after } = setup();
  pet.lay(EGG_MS);
  const egg = pet.scene();
  assert.deepEqual([egg.state, egg.label, egg.needsYou], ["egg", "Hatching", false]);
  assert.equal(after(EGG_MS - 100).state, "egg");
  const born = after(100);
  assert.deepEqual([born.state, born.variant, born.hatching, born.label], ["idle", "still", true, "Ready"]);
  assert.equal(after(1000).hatching, false);
});

test("what happens while the egg cracks does not break it, and he knows of it when he is out", () => {
  const { pet, after, hear, call } = setup();
  hear("UserPromptSubmit"); after(3000);
  pet.lay(EGG_MS);
  pet.measure({ context: 100000, window: 200000 });
  after(500);
  hear("PreToolUse", call);
  assert.equal(after(EGG_MS - 750).state, "egg");
  const out = after(3000);
  assert.deepEqual([out.state, out.variant, out.fullness], ["working", "test", 0.5]);

  // The turn ended before he was out: it is your turn, and he is no newcomer.
  const late = setup();
  late.hear("UserPromptSubmit"); late.after(3000);
  late.pet.lay(EGG_MS); late.after(500);
  late.hear("Stop", {});
  assert.deepEqual([late.after(1000).state, late.after(6000).label], ["egg", "Your turn"]);
  // And one that began before he was out.
  const early = setup();
  early.pet.lay(EGG_MS); early.after(500);
  early.hear("UserPromptSubmit");
  assert.deepEqual([early.after(1000).state, early.after(4000).label], ["egg", "Thinking"]);
});

test("an egg never hides that the session needs you: he hatches at once", () => {
  for (const ask of [h => { h("PreToolUse", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "b" }); h("PermissionRequest", { tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "b" }); },
    h => h("PreToolUse", { tool_name: "AskUserQuestion", tool_input: {}, tool_use_id: "b" })]) {
    const { pet, after, hear } = setup();
    hear("UserPromptSubmit"); after(3000);
    pet.lay(EGG_MS); after(500);
    ask(hear);
    assert.equal(after(250).needsYou, true);
    assert.equal(after(2000).state, "waiting");
  }
});

test("a new mate who comes while only helpers are at work swarms with them, and is done when they are", () => {
  for (const ms of [0, EGG_MS]) {
    const { pet, after, hear } = setup();
    hear("UserPromptSubmit"); after(3000);
    hear("Stop", { background_tasks: [{ id: "a", type: "subagent" }] }); after(3000);
    pet.lay(ms);
    if (!ms) pet.hatch();
    assert.equal(after(ms + 2000).state, "swarming");
    hear("SubagentStop", { agent_id: "a" });
    assert.deepEqual([after(3000).label, after(600000).label], ["Your turn", "Done"]);
  }
});

test("somebody who is already out does not hatch twice", () => {
  const { pet, after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  pet.hatch();
  assert.deepEqual([pet.scene().label, pet.scene().hatching], ["Thinking", false]);
});

test("a cleared conversation is a new egg", () => {
  const { after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("SessionEnd", { reason: "clear" });
  assert.equal(after(250).state, "egg");
});

test("the scene stands still while nothing changes, so the panel is not redrawn", () => {
  const { after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", { last_assistant_message: "Done." });
  const first = after(6000);
  assert.deepEqual(after(2000), first);
});

test("usage fills him up; before he hatches it is only the window that counts", () => {
  const { pet, after, hear } = setup();
  pet.measure({ context: 50000, window: 200000 });
  assert.equal(pet.scene().state, "egg");
  hear("UserPromptSubmit"); after(500);
  pet.measure({ context: 100000, window: 200000, spent: 1000 });
  assert.equal(after(1000).fullness, 0.5);
});

test("a scene says what to draw and never what you wrote", () => {
  const { after, hear } = setup();
  hear("UserPromptSubmit", { prompt: "my secret plan" });
  hear("Stop", { last_assistant_message: "the secret answer" });
  assert.doesNotMatch(JSON.stringify(after(3000)), /secret/);
});

test("with nothing to do he looks over to the one who needs you, and at work he does not", () => {
  const { pet, after, hear, call } = setup();
  hear("UserPromptSubmit"); after(3000);
  pet.callers = ["Zed"];
  hear("PreToolUse", call);
  assert.equal(after(3000).glance, false);
  hear("PostToolUse", { ...call, tool_response: { stdout: "ok", stderr: "" } });
  hear("Stop", {});
  const free = after(8000);
  assert.deepEqual([free.label, free.detail, free.glance, free.needsYou], ["Your turn", "Zed needs you", true, false]);
  pet.callers = ["Zed", "Bo"];
  assert.equal(pet.scene().detail, "2 others need you");
  pet.callers = [];
  assert.equal(after(900000).state, "asleep");
  pet.callers = ["Zed"];
  const woken = pet.scene();
  assert.deepEqual([woken.state, woken.variant, woken.settled, woken.glance], ["idle", "done", true, true], "it wakes him");
});

test("he is stuffed from three quarters of the room there is, and relieved when it is made", () => {
  const { pet, after, hear } = setup(), stuffedAt = usage => { pet.measure(usage); return pet.scene().stuffed; };
  hear("UserPromptSubmit"); after(3000);
  assert.equal(pet.scene().stuffed, false, "nothing is known yet");
  assert.deepEqual([149000, 150000].map(context => stuffedAt({ context, window: 200000 })), [false, true]);
  assert.equal(stuffedAt({ context: 90000, window: 200000 }), false);
  assert.equal(stuffedAt({ window: 200000, room: 120000 }), true, "room is made at 120,000 here");
  assert.equal(stuffedAt({ context: 90000, window: 1000000 }), false, "another model: how much room it has is not known yet");
  pet.measure({ context: 90000, window: 200000, room: 120000 });
  hear("PostCompact", { trigger: "auto" });
  pet.measure({ context: 20000, window: 200000 });
  const relieved = after(2000);
  assert.deepEqual([relieved.stuffed, relieved.variant, relieved.label], [false, "relieved", "Phew"]);
});

test("on his birthday he stands ready with a cake, and gets to work like any other day", () => {
  const noon = (year, day) => new Date(year, 6, day, 12).getTime(), clock = { ms: noon(2028, 8) }, pet = new PanelPet({ now: () => clock.ms });
  pet.id = noon(2026, 8).toString(36) + "abc";
  pet.hatch();
  clock.ms += 3000;
  const scene = pet.scene();
  assert.deepEqual([scene.variant, scene.label, scene.detail], ["birthday", "Ready", birthdayNote(2)]);
  pet.hear({ hook_event_name: "UserPromptSubmit" });
  clock.ms += 3000;
  assert.equal(pet.scene().label, "Thinking");
  const other = new PanelPet({ now: () => noon(2028, 9) });
  other.id = pet.id; other.hatch();
  assert.equal(other.scene().variant, "still");
});

test("how he says goodbye is a scene like any other", () => {
  const { after } = setup(), usual = Object.keys(after(100)).sort();
  for (const why of Object.keys(GOODBYES)) {
    const scene = goodbye(why);
    assert.deepEqual(Object.keys(scene).sort(), usual);
    assert.deepEqual([scene.state, scene.detail, scene.needsYou], ["idle", GOODBYES[why], false]);
  }
});

test("a question at the end of a turn is held up until you write again, and one who comes in later knows of it", () => {
  const ask = { tool_name: "mcp__ccd_turn__wrap_up", tool_input: { recap: "It works.", ask: "Commit this work?" }, tool_use_id: "w" };
  const { after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("PreToolUse", ask); after(1000); hear("PostToolUse", { ...ask, tool_response: "Shown." }); hear("Stop", { last_assistant_message: "All done." });
  const scene = after(15_000);
  assert.deepEqual([scene.state, scene.variant, scene.detail, scene.needsYou], ["waiting", "question", "Commit this work?", true]);
  assert.equal(after(600_000).variant, "question", "he does not get impatient: nothing stands still");
  hear("UserPromptSubmit");
  assert.equal(after(2000).needsYou, false);

  const later = setup();
  for (const [name, more] of [["UserPromptSubmit", {}], ["PreToolUse", ask], ["PostToolUse", { ...ask, tool_response: "Shown." }], ["Stop", { last_assistant_message: "All done." }]]) later.pet.mapper.map({ hook_event_name: name, ...more });
  later.pet.hatch();
  assert.equal(later.after(8000).detail, "Commit this work?");
});

const running = (...commands) => ({ background_tasks: commands.map((command, i) => ({ id: "s" + i, type: "shell", status: "running", command })) });

test("he is not done while a command still runs, however long it takes, and done when it is over", () => {
  const { pet, after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", running("npm test", "npm run build"));
  for (const ms of [4000, 60000, 7200000]) {
    const scene = after(ms);
    assert.deepEqual([scene.state, scene.label, scene.detail, scene.rest, scene.needsYou, pet.isBusy], ["working", "Running a command", "2 things still running", "", false, true], ms);
  }
  hear("TaskOver", { task_id: "s1" });
  const left = after(8000);
  assert.deepEqual([left.variant, left.label, left.detail], ["test", "Running the tests", "In the background"]);
  // You stop it in the app: no turn begins, and he has finished all the same.
  hear("TaskOver", { task_id: "s0" });
  const done = after(8000);
  assert.deepEqual([done.state, done.variant, done.label, done.detail, done.rest, pet.isBusy], ["idle", "done", "Your turn", "Finished its turn", "done", false]);
  assert.deepEqual([after(120000).label, after(1).rest], ["Done", "done"]);
});

test("a question, and an error, still come before what runs in the background", () => {
  const { after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", { ...running("npm test"), last_assistant_message: "The tests run. Shall I commit?" });
  const asks = after(8000);
  assert.deepEqual([asks.state, asks.needsYou, asks.rest], ["waiting", true, ""]);
  hear("UserPromptSubmit"); after(3000); hear("StopFailure", { error: "rate_limit" });
  assert.equal(after(8000).needsYou, true);
});

test("news from the background is not a prompt of yours, and he does not say so", () => {
  const { after, hear } = setup(), news = "<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>";
  hear("UserPromptSubmit", { prompt: "build it" });
  assert.equal(after(3000).detail, "Taking in your prompt");
  hear("Stop", running("npm run build")); after(8000);
  hear("TaskOver", { task_id: "s0" }); hear("UserPromptSubmit", { prompt: news });
  const scene = after(3000);
  assert.deepEqual([scene.state, scene.variant, scene.detail], ["idle", "pondering", "Working out the next step"]);
});

test("a watch is one too, by its own words", () => {
  const { after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", { background_tasks: [{ id: "m", type: "monitor", status: "running", command: "tail -f app.log" }] });
  const scene = after(8000);
  assert.deepEqual([scene.label, scene.detail, scene.rest], ["Keeping watch", "In the background", ""]);
});

test("a server that stays on does not keep him from being done, and he says so", () => {
  const { pet, after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", running("npm run dev"));
  const scene = after(8000);
  assert.deepEqual([scene.variant, scene.detail, scene.rest, pet.isBusy], ["done", "Server still on", "done", false]);
});

test("one who is to go on by himself later is not done", () => {
  const { pet, after, hear } = setup();
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", { background_tasks: [], session_crons: [{ id: "c" }] });
  for (const ms of [8000, 600000]) { const scene = after(ms); assert.deepEqual([scene.state, scene.label, scene.detail, scene.rest], ["asleep", "On a break", "Goes on by itself later", "later"]); }
  assert.equal(pet.isBusy, false);
});

test("a turn you stopped never becomes one that is done", () => {
  const { after, hear } = setup();
  hear("UserPromptSubmit"); after(3000); hear("Interrupt");
  const first = after(8000), later = after(600000);
  assert.deepEqual([first.variant, first.detail, first.rest], ["stopped", "You stopped it", "stopped"]);
  assert.deepEqual([later.state, later.label, later.detail, later.rest], ["asleep", "Stopped", "You stopped it", "stopped"]);
});

test("brought in while a command still runs, he is at work and not waiting for your first prompt", () => {
  const { pet, after, hear } = setup();
  hear("UserPromptSubmit"); hear("Stop", running("npm run build"));
  pet.lay(); pet.hatch();
  const scene = after(8000);
  assert.deepEqual([scene.state, scene.detail, scene.rest], ["working", "In the background", ""]);
});
