/**
 * What the clock and the calendar say about a moment, in your own time zone.
 * These are facts like any other: the same moment always gives the same
 * answer, and nothing here is chance. What he does with them is decided in
 * direct.js. Pure logic, no DOM.
 */

/** Friday counts as nearly the weekend from this hour. */
export const FRIDAY_FROM = 12;
/** It is late from this hour until that one. */
export const LATE_FROM = 22, LATE_UNTIL = 6;

/** @param {number} ms since 1970 */
export function dayFacts(ms) {
  const date = new Date(ms), hour = date.getHours();
  return {
    isFriday: date.getDay() === 5 && hour >= FRIDAY_FROM,
    isLate: hour >= LATE_FROM || hour < LATE_UNTIL,
    isDecember: date.getMonth() === 11,
  };
}

/** No mate is older than the plugin: an id that says so was not made from a date. */
const FIRST_MATE = Date.UTC(2026, 0, 1);

/**
 * How many years old a mate is if today is his birthday, and 0 on every other day, the one he was made on included. A
 * mate's id starts with the moment he was designed, in ms since 1970 and base 36: eight characters until the year 2059.
 */
export function ageToday(id, ms) {
  const made = /^[0-9a-z]{8}/.test(id) ? parseInt(id.slice(0, 8), 36) : NaN;
  if (!(made >= FIRST_MATE && made <= ms)) return 0;
  const born = new Date(made), today = new Date(ms);
  // One made on 29 February has his on 1 March when there is no such day.
  const birthday = new Date(today.getFullYear(), born.getMonth(), born.getDate());
  const isToday = birthday.getMonth() === today.getMonth() && birthday.getDate() === today.getDate();
  return isToday ? today.getFullYear() - born.getFullYear() : 0;
}
