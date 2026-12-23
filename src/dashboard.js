/**
 * The dashboard: a small screen for every live session, each with its own pet
 * and a line about what he is doing. Clicking one opens him. main.js decides
 * who is on it and what each is doing; this only puts it on the page.
 */
import { createRenderer, SCREEN } from "./render.js";
import { COLORS } from "./wardrobe.js";

/** Where a still picture is taken: far enough in that whatever has an ending has ended (see LENGTHS in stage.js), and with his eyes open. */
export const STILL = Object.freeze({ since: 3000, clock: 2300 });

/** A view held still, for people who ask their system for less motion: the pose and the words, with nothing moving. */
export const still = view => ({ ...view, hatch: Infinity, act: { ...view.act, since: STILL.since } });

const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

/**
 * @param {HTMLElement} list an empty <ul>
 * @param {(id: string) => void} onOpen called when a pet is clicked
 */
export function createDashboard(list, onOpen) {
  const doc = list.ownerDocument, tiles = new Map();
  const el = (tag, className, ...kids) => { const n = doc.createElement(tag); n.className = className; n.append(...kids); return n; };

  function add(id) {
    const canvas = Object.assign(doc.createElement("canvas"), { width: SCREEN.W, height: SCREEN.H });
    canvas.setAttribute("aria-hidden", "true");   // the words under it say it
    const name = el("strong", ""), project = el("span", "project"), state = el("span", "state"), detail = el("span", "detail"), flag = el("span", "tag flag", "Needs you");
    flag.hidden = true;
    const button = el("button", "mate", el("span", "screen", canvas, flag), el("span", "who", name, project), el("span", "doing", state, detail));
    button.type = "button";
    button.addEventListener("click", () => onOpen(id));
    const item = el("li", "", button);
    list.append(item);
    tiles.set(id, { item, button, name, project, state, detail, flag, renderer: createRenderer(canvas.getContext("2d")) });
  }

  return {
    /** Draw one pet as he is now, adding his screen if he is new. `text` is his caption in two parts (tileCaption in labels.js). */
    draw(id, { look, project, view, text, needsYou }, clock) {
      if (!tiles.has(id)) add(id);
      const tile = tiles.get(id);
      tile.button.style.setProperty("--pet", COLORS[look.color]);
      tile.button.classList.toggle("calling", needsYou);
      tile.flag.hidden = !needsYou;
      setText(tile.name, look.name);
      setText(tile.project, project);
      setText(tile.state, text.state);
      setText(tile.detail, text.detail);
      if (tile.project.title !== project) tile.project.title = project;   // on the name it explains, not on the button, which would read it out twice
      tile.renderer.draw(view.state, { tool: view.tool, act: view.act, babies: view.babies, hatch: view.hatch, stuffed: view.stuffed, wear: view.wear, ...view.stats }, clock, look);
    },
    /** Take away the screens of everyone not in `ids`. */
    keep(ids) {
      for (const [id, tile] of tiles) if (!ids.has(id)) { tile.item.remove(); tiles.delete(id); }
    },
    focus(id) { if (tiles.has(id)) tiles.get(id).button.focus({ preventScroll: true }); },
  };
}
