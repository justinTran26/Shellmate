import assert from "node:assert/strict";
import { test } from "node:test";
import { ageToday, dayFacts } from "../src/calendar.js";

/** A moment where you are: whatever the time zone, the clock on the wall says this. */
const at = (year, month, day, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute).getTime();
/** A mate's id as the plugin makes it. */
const madeAt = ms => ms.toString(36) + "k3x9qz";

test("the week, the hour and the month, where you are", () => {
  assert.deepEqual(dayFacts(at(2026, 7, 8)), { isFriday: false, isLate: false, isDecember: false }, "a Wednesday noon in July");
  assert.deepEqual([at(2026, 7, 10, 11, 59), at(2026, 7, 10, 12), at(2026, 7, 10, 23), at(2026, 7, 11, 0)].map(ms => dayFacts(ms).isFriday), [false, true, true, false], "Friday from noon");
  assert.deepEqual([21, 22, 23, 0, 5, 6].map(hour => dayFacts(at(2026, 7, 8, hour)).isLate), [false, true, true, true, true, false]);
  assert.deepEqual([at(2026, 11, 30, 23), at(2026, 12, 1, 0), at(2026, 12, 31, 23), at(2027, 1, 1, 0)].map(ms => dayFacts(ms).isDecember), [false, true, true, false]);
});

test("a mate's birthday is the day he was designed, every year but that one", () => {
  const id = madeAt(at(2026, 7, 8, 23, 30));
  assert.equal(ageToday(id, at(2026, 7, 8, 23, 45)), 0, "he was made today");
  assert.deepEqual([at(2027, 7, 7, 23), at(2027, 7, 8, 0), at(2027, 7, 8, 23), at(2027, 7, 9, 0)].map(ms => ageToday(id, ms)), [0, 1, 1, 0]);
  assert.equal(ageToday(id, at(2031, 7, 8)), 5);
  const leap = madeAt(at(2028, 2, 29));
  assert.deepEqual([at(2029, 2, 28), at(2029, 3, 1), at(2032, 2, 29), at(2032, 3, 1)].map(ms => ageToday(leap, ms)), [0, 1, 4, 0], "29 February");
});

test("an id that holds no date has no birthday", () => {
  for (const id of ["", "bo", "zed", "me-and-my-mate", "zzzzzzzzzz", "00000000ab"]) assert.equal(ageToday(id, at(2027, 7, 8)), 0, String(id));
});
