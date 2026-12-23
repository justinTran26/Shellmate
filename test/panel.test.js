import assert from "node:assert/strict";
import { test } from "node:test";
import { PanelPet } from "../src/panel.js";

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

  // And if their stop is never heard, he does not swarm for ever.
  hear("UserPromptSubmit"); after(3000);
  hear("Stop", { background_tasks: [{ id: "c", type: "subagent" }] });
  assert.equal(after(60000).state, "swarming");
  assert.deepEqual([after(600000).state === "swarming", pet.isBusy], [false, false]);
});

test("brought in mid-turn, he starts as an egg and then joins in", () => {
  const { pet, after, hear } = setup();
  hear("UserPromptSubmit");
  pet.lay();
  assert.equal(after(1000).state, "egg");
  pet.hatch();
  assert.equal(after(500).label, "Thinking");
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
