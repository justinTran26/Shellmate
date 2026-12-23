/**
 * The build-your-pet form. It is generated from PARTS in appearance.js, so a
 * new option shows up here without touching this file.
 */
import { DEFAULT_APPEARANCE, NAME_MAX, PARTS, normalizeAppearance, randomAppearance, withGuy } from "./appearance.js";
import { FACE, PORTRAIT, drawFace, drawPortrait } from "./render.js";
import { COLORS } from "./wardrobe.js";

/**
 * @param {HTMLElement} root an empty container; hidden until open() is called
 * @param {{ onChange: (appearance: object) => void, onDone: (appearance: object) => void, onCancel?: () => void }} handlers
 *        onChange fires on every edit (for the live preview), onDone when the form is submitted,
 *        onCancel when Cancel is pressed (only offered when editing a pet that already exists).
 */
export function createBuilder(root, { onChange, onDone, onCancel = () => {} }) {
  const doc = root.ownerDocument;
  const el = (tag, props, ...kids) => { const n = Object.assign(doc.createElement(tag), props); n.append(...kids); return n; };

  const title = el("h2", { id: "builderTitle", tabIndex: -1 });
  const intro = el("p", { className: "hint" });
  const nameHint = el("span", { id: "petNameHint", className: "hint", textContent: `Up to ${NAME_MAX} characters` });
  const nameInput = el("input", { id: "petNameInput", type: "text", maxLength: NAME_MAX, placeholder: DEFAULT_APPEARANCE.name,
    autocomplete: "off", autocapitalize: "words", spellcheck: false, enterKeyHint: "done" });
  nameInput.setAttribute("aria-describedby", nameHint.id);
  const random = el("button", { type: "button", textContent: "Surprise me" });
  const cancel = el("button", { type: "button", textContent: "Cancel" });
  const submit = el("button", { type: "submit", className: "primary" });
  const form = el("form", { noValidate: true },
    el("div", { className: "field" }, el("label", { htmlFor: nameInput.id, textContent: "Name" }), nameInput, nameHint));

  /** What each option would look like on: redrawn whenever anything changes. */
  const pictures = [];
  for (const [key, heading, choices] of PARTS) {
    const tiles = el("div", { className: "tiles " + key });
    for (const [id, label] of choices) {
      const input = el("input", { type: "radio", name: key, value: id });
      if (key === "color") {
        const swatch = el("i", {});
        swatch.style.background = COLORS[id];
        input.setAttribute("aria-label", label);
        tiles.append(el("label", { className: "tile", title: label }, input, swatch));
      } else {
        const size = key === "eyes" ? FACE : PORTRAIT, canvas = el("canvas", { width: size.W, height: size.H });
        canvas.setAttribute("aria-hidden", "true");   // the label says it
        pictures.push({ key, id, ctx: canvas.getContext("2d") });
        tiles.append(el("label", { className: "tile" }, input, canvas, el("span", {}, label)));
      }
    }
    form.append(el("fieldset", {}, el("legend", { textContent: heading }), tiles));
  }
  form.append(el("div", { className: "actions" }, random, cancel, submit));
  root.append(title, intro, form);

  const read = () => {
    const data = { name: nameInput.value };
    for (const [key] of PARTS) data[key] = form.elements[key].value;
    return normalizeAppearance(data);
  };
  const write = appearance => {
    nameInput.value = appearance.name;
    show(appearance);
  };
  let shown = null;
  const show = look => {
    for (const [key] of PARTS) form.elements[key].value = look[key];
    if (!shown || PARTS.some(([key]) => shown[key] !== look[key])) {   // typing a name changes no picture
      for (const { key, id, ctx } of pictures) (key === "eyes" ? drawFace : drawPortrait)(ctx, key === "guy" ? withGuy(look, id) : { ...look, [key]: id });
    }
    shown = look;
  };

  form.addEventListener("input", e => {
    const next = read(), look = e.target.name === "guy" ? { ...withGuy(shown, next.guy), name: next.name } : next;
    show(look);
    onChange(look);
  });
  // Leaving the name field shows the name as it will be saved (characters that are not allowed are dropped).
  // An empty field stays empty, with the default name showing as the placeholder.
  nameInput.addEventListener("change", () => { if (nameInput.value.trim()) nameInput.value = read().name; });
  random.addEventListener("click", () => {
    const next = randomAppearance(Math.random, read().name);
    write(next);
    onChange(next);
  });
  cancel.addEventListener("click", () => onCancel());
  form.addEventListener("submit", e => {
    e.preventDefault();
    onDone(read());
  });

  return {
    /** @param {object} appearance @param {{ firstTime?: boolean }} [options] */
    open(appearance, { firstTime = false } = {}) {
      write(normalizeAppearance(appearance));
      title.textContent = firstTime ? "Build your pet" : "Edit your pet";
      intro.textContent = firstTime
        ? "Pick a look and a name, then hatch him. You can change everything later."
        : "Changes show on the pet as you make them.";
      submit.textContent = firstTime ? "Hatch" : "Done";
      cancel.hidden = firstTime;
      root.hidden = false;
      // Reopened from a button that is now hidden: put keyboard and screen-reader focus on the form.
      if (!firstTime) title.focus({ preventScroll: true });
    },
    close() { root.hidden = true; },
  };
}
