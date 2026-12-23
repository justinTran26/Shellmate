import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_APPEARANCE } from "../src/appearance.js";
import { STILL, createDashboard, still } from "../src/dashboard.js";
import { PREVIEWS } from "../src/labels.js";
import { lengthOf } from "../src/stage.js";

/** As much of a page as the dashboard needs. */
class Node {
  constructor(tag, doc) {
    Object.assign(this, { tag, ownerDocument: doc, kids: [], className: "", text: "", hidden: false, title: "", heard: {} });
    this.style = { setProperty: (name, value) => { this.style[name] = value; } };
    this.classList = { toggle: (name, on) => { this[name] = on; } };
  }
  append(...kids) { for (const kid of kids) { if (typeof kid === "string") this.text += kid; else { kid.parent = this; this.kids.push(kid); } } }
  remove() { this.parent.kids = this.parent.kids.filter(kid => kid !== this); }
  get textContent() { return this.text + this.kids.map(kid => kid.textContent).join(""); }
  set textContent(text) { this.kids = []; this.text = text; }
  setAttribute() {}
  addEventListener(name, call) { this.heard[name] = call; }
  focus() { this.ownerDocument.activeElement = this; }
  getContext() { return { fillRect() {} }; }
  find(className) { return this.className.split(" ").includes(className) ? this : this.kids.map(kid => kid.find(className)).find(Boolean); }
}
function page() {
  const doc = { createElement: tag => new Node(tag, doc) };
  return new Node("ul", doc);
}
const view = { state: "idle", tool: "", act: { variant: "calm", since: 0 }, babies: 0, hatch: Infinity, stats: { fullness: 0, mood: 1, energy: 1 } };
const shown = extra => ({ look: DEFAULT_APPEARANCE, project: "shop", view, text: { state: "Thinking", detail: "Working out the next step" }, needsYou: false, ...extra });

test("each pet has a card: his name, his project, and what he is doing in two parts", () => {
  const list = page(), opened = [], board = createDashboard(list, id => opened.push(id));
  board.draw("a", shown(), 0);
  board.draw("b", shown({ project: "blog", needsYou: true, text: { state: "Asked you a question", detail: "" } }), 0);
  board.draw("a", shown({ text: { state: "Editing", detail: "a.js" } }), 100);
  assert.equal(list.kids.length, 2);
  const [a, b] = list.kids;
  assert.deepEqual([a.find("state").textContent, a.find("detail").textContent, a.find("project").textContent], ["Editing", "a.js", "shop"]);
  assert.deepEqual([b.find("state").textContent, b.find("detail").textContent], ["Asked you a question", ""], "nothing left over beside it");
  assert.deepEqual([a.find("flag").hidden, b.find("flag").hidden], [true, false]);
  assert.deepEqual([a.find("project").title, a.find("mate").title], ["shop", ""], "the full name is on the name it explains, where it is not read out twice");
  b.find("mate").heard.click();
  assert.deepEqual(opened, ["b"]);
  board.focus("a");
  assert.equal(list.ownerDocument.activeElement, a.find("mate"));
  board.keep(new Set(["b"]));
  assert.deepEqual(list.kids, [b]);
});

test("with less motion a pose is one still picture, taken when whatever has an ending has ended", () => {
  for (const [value] of PREVIEWS) {
    const [state, tool, variant] = value.split(":"), at = since => ({ ...view, state, tool, hatch: since, act: { variant, since } });
    assert.deepEqual(still(at(10)), still(at(5000)), value);
    const { ms, once } = lengthOf(at(0));
    if (once) assert.ok(STILL.since >= ms, value);
  }
  assert.equal(still(view).act.variant, "calm", "what he is doing still shows");
});
