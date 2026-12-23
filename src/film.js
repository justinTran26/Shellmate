/**
 * What is on screen in the plugin, picture by picture. He does one thing after
 * another, and each is a picture of its own (see svg.js). The film knows which
 * one is up and how far it has got, so that the next one can begin with exactly
 * that and let it melt away. It also hands out the same text for as long as he
 * does the same thing: the app puts a picture that differs in one letter up
 * anew, and he would start over. No DOM.
 */
import { frameAt, playing } from "./svg.js";

export class Film {
  constructor() {
    this.time = 0;
    this.last = new Map();   // what was drawn the time before, by its place on screen
    this.now = new Map();    // and this time
  }

  /** Everything on screen is about to be drawn, at this moment (ms). What is not drawn again is gone, and nothing melts out of it later. */
  roll(time) {
    this.time = time;
    this.last = this.now;
    this.now = new Map();
  }

  /**
   * @param {string} place whose picture it is: one at a time in each place
   * @param {string} svg the picture (see animatedSvg)
   * @param {number} take which showing of it: a new one starts it over
   * @param {number} [from] how far into it he is when it comes up, ms
   * @returns {string} what to show there
   */
  show(place, svg, take, from = 0) {
    const was = this.last.get(place);
    const shot = was && was.svg === svg && was.take === take ? was
      : { svg, take, began: this.time - from, source: playing(svg, take, from, was && frameAt(was.svg, Math.max(0, this.time - was.began))) };
    this.now.set(place, shot);
    return shot.source;
  }
}
