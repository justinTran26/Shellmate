/**
 * The drawing kit the guys, their hats and their props are made with: simple
 * shapes, shaded and outlined the same way, so everything looks like it
 * belongs together. A Pen keeps a list of what is drawn with it, and works out
 * the pixels when they are asked for; render.js copies them to a canvas. From
 * one frame to the next most of that list is the same, and what has been worked
 * out before is not worked out again: shapes, layers and whole pictures are
 * looked up by what was asked for. No DOM.
 *
 * Coordinates are the guy's own: x 0..40 with his middle at 20, feet on row 31.
 * Props sit to his right, around x 52.
 */

export const WHITE = "#ffffff";
export const CREAM = "#fff3e0";
export const PAPER = "#fff6e6";

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

// Every colour in a picture is one of a few dozen mixes, asked for thousands of times.
const mixes = new Map();

/** The colour `k` of the way from a to b. Colours are always "#rrggbb", in lower case. */
export function mix(a, b, k) {
  const key = a + b + k;
  let mixed = mixes.get(key);
  if (!mixed) {
    const to = channels(b);
    mixed = "#" + channels(a).map((v, i) => Math.round(v + (to[i] - v) * k).toString(16).padStart(2, "0")).join("");
    mixes.set(key, mixed);
  }
  return mixed;
}

/** The same colour in shadow. */
export const shade = c => mix(c, "#33285a", 0.2);

/** Whether two colours are too close to tell apart next to each other. */
export function near(a, b) {
  const to = channels(b);
  return channels(a).reduce((sum, v, i) => sum + Math.abs(v - to[i]), 0) < 70;
}

// Pixels are kept in a Map under one number per position, which leaves room for negative coordinates.
const MARGIN = 32, ROW = 256;
const keyOf = (x, y) => (y + MARGIN) * ROW + x + MARGIN;
/** The way from one position to another, as the difference between their numbers. */
const wayOf = (dx, dy) => dy * ROW + dx;
export const xOf = key => (key % ROW) - MARGIN;
export const yOf = key => Math.floor(key / ROW) - MARGIN;
const NEIGHBOURS = [-1, 1, -ROW, ROW];

/* ---- what has been worked out before. None of it is ever changed, only added to and thrown away. ---- */

const shapes = new Map(), layers = new Map(), pictures = new Map();
const SHAPES_MAX = 1500, LAYERS_MAX = 500, PICTURES_MAX = 150;
function remembered(kept, max, key, make) {
  let one = kept.get(key);
  if (!one) {
    one = make();
    if (kept.size >= max) kept.clear();
    kept.set(key, one);
  }
  return one;
}

/* ---- the shapes: each says what it is made of with put(x, y, colour), and then in whole pixels ---- */

const SHAPES = {
  dot(put, x, y, c) { put(x, y, c); },
  box(put, x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); },
  oval(put, cx, cy, rx, ry, c, flat, bottom) {
    const hit = (x, y) => ((x - cx) / (rx + 0.35)) ** 2 + ((y - cy) / (ry + 0.35)) ** 2 <= 1;
    for (let y = Math.floor(cy - ry - 1); y <= Math.min(cy + ry + 1, bottom); y++) {
      for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        if (hit(x, y)) put(x, y, flat || (hit(x + 2, y + 1) && y < bottom) ? c : shade(c));
      }
    }
  },
  round(put, x, y, w, h, r, c, flat) {
    for (let j = 0; j < h; j++) {
      const e = Math.min(j, h - 1 - j);
      const inset = e < r ? Math.round(r - Math.sqrt(Math.max(0, r * r - (r - e - 0.5) ** 2))) : 0;
      for (let i = inset; i < w - inset; i++) put(x + i, y + j, flat || (i < w - inset - 2 && j < h - 1) ? c : shade(c));
    }
  },
  // A row at a time: where its edges cross the row is worked out once, not for every pixel.
  poly(put, points, c) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]), left = Math.floor(Math.min(...xs)), right = Math.max(...xs), bottom = Math.max(...ys);
    for (let y = Math.floor(Math.min(...ys)); y <= bottom; y++) {
      const py = y + 0.01, crossings = [];
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i], [xj, yj] = points[j];
        if ((yi > py) !== (yj > py)) crossings.push((xj - xi) * (py - yi) / (yj - yi) + xi);
      }
      if (!crossings.length) continue;
      for (let x = left; x <= right; x++) {
        let on = false;
        for (const crossing of crossings) if (x - 0.01 < crossing) on = !on;
        if (on) put(x, y, c);
      }
    }
  },
  curve(put, points, c, flat) {
    const n = points.length, path = [];
    for (let i = 0; i < n; i++) {
      const [a, b, d, e] = [-1, 0, 1, 2].map(k => points[(i + k + n) % n]);
      for (let s = 0; s < 10; s++) {
        const t = s / 10;
        path.push([0, 1].map(k => 0.5 * (2 * b[k] + (d[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * t * t + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * t * t * t)));
      }
    }
    const filled = pixelsOf("poly", [path, c]);
    for (const key of filled.keys()) put(xOf(key), yOf(key), flat || filled.has(key + ROW + 2) ? c : shade(c));
  },
  line(put, [x0, y0], [x1, y1], w, c) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))), o = w >> 1;
    for (let i = 0; i <= n; i++) SHAPES.box(put, x0 + (x1 - x0) * i / n - o, y0 + (y1 - y0) * i / n - o, w, w, c);
  },
  art(put, rows, x, y, c) {
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === "X") put(x + i, y + j, c); });
  },
};

/** The pixels of one shape. */
function pixelsOf(shape, args) {
  const pixels = new Map();
  SHAPES[shape]((x, y, c) => pixels.set(keyOf(Math.round(x), Math.round(y)), c), ...args);
  return pixels;
}

/** What a group comes to: its pixels by themselves, and the places all round them. */
const groupOf = own => remembered(layers, LAYERS_MAX, namesOf(own), () => {
  const pixels = play(own, new Map()), rim = new Set();
  for (const key of pixels.keys()) for (const step of NEIGHBOURS) if (!pixels.has(key + step)) rim.add(key + step);
  return { pixels, rim };
});
const namesOf = steps => steps.map(step => step.name).join(" ");

/** Draw what was asked for on `pixels`, one step after another. Only a layer needs to know the pen: for its edge, and for what is behind it. */
function play(steps, pixels, pen) {
  for (const { kind, shape, args, look, way, middle, own, soft } of steps) {
    if (kind === "shape") {
      for (const [key, c] of remembered(shapes, SHAPES_MAX, look, () => pixelsOf(shape, args))) pixels.set(key + way, c);
      continue;
    }
    const group = groupOf(own);
    if (kind === "cut") for (const key of group.pixels.keys()) pixels.delete(key);
    else if (kind === "inside") { for (const [key, c] of group.pixels) if (pixels.has(key)) pixels.set(key, c); }
    else if (kind === "both") for (const [key, c] of group.pixels) { pixels.set(key, c); pixels.set(key + 2 * (middle - xOf(key)), c); }
    else {
      const { edge, back } = pen, behind = back?.pixels, line = [];
      for (const key of group.rim) {
        const under = !soft ? undefined : !behind ? pixels.get(key) : pixels.has(key) ? undefined : behind.get(key);
        line.push([key, under && under !== edge ? mix(under, "#2a2148", 0.3) : edge]);
      }
      for (const [key, c] of line) pixels.set(key, c);
      for (const [key, c] of group.pixels) pixels.set(key, c);
    }
  }
  return pixels;
}

export class Pen {
  /**
   * @param {string} colour the main colour: outlines and dark details are a deep version of it
   * @param {Pen} [back] what is already in the picture behind this: a soft layer blends into that
   */
  constructor(colour, back = null) {
    this.back = back;
    this.edge = mix(colour, "#1b1930", 0.76);
    this.ink = mix(colour, "#14122a", 0.9);
    this.steps = [];           // everything asked for so far
    this.group = this.steps;   // what is being drawn into right now: the picture itself, or a group
    this.dx = 0; this.dy = 0;
  }

  /** The whole picture: colours by position (see xOf and yOf). It is shared, and not to be changed: the same picture is the same Map. */
  get pixels() {
    const isBlended = this.back && this.steps.some(step => step.soft);
    return remembered(pictures, PICTURES_MAX, `${this.edge} ${namesOf(this.steps)}${isBlended ? ` on ${this.back.edge} ${namesOf(this.back.steps)}` : ""}`, () => play(this.steps, new Map(), this));
  }

  /** Every pixel as fn(x, y, colour). */
  each(fn) { for (const [key, colour] of this.pixels) fn(xOf(key), yOf(key), colour); }

  /* ---- grouping ---- */

  /** Draw fn moved by (dx, dy), in whole pixels. */
  at(dx, dy, fn) {
    this.dx += dx; this.dy += dy;
    fn();
    this.dx -= dx; this.dy -= dy;
  }

  /** What fn draws, as a group of its own. */
  #apart(fn) {
    const before = this.group, own = this.group = [];
    fn();
    this.group = before;
    return own;
  }

  #step(to, kind, own, more = {}) { to.push({ kind, own, ...more, name: `${kind}${more.soft ? "~" : ""}${more.middle ?? ""}(${namesOf(own)})` }); }

  /**
   * A layer: everything fn draws gets one outline round the whole of it. A
   * `soft` layer blends into what is already behind it, so a head sits on a
   * body without a hard line between the two. It is a part of the picture
   * itself, also when it is drawn inside a group.
   */
  layer(fn, soft = false) { this.#step(this.steps, "layer", this.#apart(fn), { soft }); }

  /** Erase what fn draws from the current layer. */
  cut(fn) { this.#step(this.group, "cut", this.#apart(fn)); }

  /** Draw fn only where the current layer already has something: markings that stay inside the shape. */
  inside(fn) { this.#step(this.group, "inside", this.#apart(fn)); }

  /** Draw fn, and its mirror image on the other side of his middle (x = 20). */
  both(fn) { this.#step(this.group, "both", this.#apart(fn), { middle: 20 + this.dx }); }

  /* ---- shapes. `flat` leaves out the shading along the lower right. ---- */

  #shape(shape, ...args) {
    const look = `${shape} ${args.join()}`;
    this.group.push({ kind: "shape", shape, args, look, way: wayOf(this.dx, this.dy), name: `${look}@${this.dx},${this.dy}` });
  }

  put(x, y, c) { this.#shape("dot", x, y, c); }

  box(x, y, w, h, c) { this.#shape("box", x, y, w, h, c); }

  /** An ellipse centred on (cx, cy). Rows below `bottom` are left off. */
  oval(cx, cy, rx, ry, c, flat = false, bottom = Infinity) { this.#shape("oval", cx, cy, rx, ry, c, flat, bottom); }

  /** A box with corners rounded by r. */
  round(x, y, w, h, r, c, flat = false) { this.#shape("round", x, y, w, h, r, c, flat); }

  /** A filled polygon. */
  poly(points, c) { this.#shape("poly", points, c); }

  /** A smooth closed curve through the points (a Catmull-Rom spline), filled. */
  curve(points, c, flat = false) { this.#shape("curve", points, c, flat); }

  /** A line `w` pixels thick. */
  line(from, to, w, c) { this.#shape("line", from, to, w, c); }

  /** Pixel art: rows of text in which every "X" is a pixel. */
  art(rows, x, y, c) { this.#shape("art", rows, x, y, c); }
}
