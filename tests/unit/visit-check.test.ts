import assert from "node:assert/strict";
import { test } from "node:test";
import { checkVisit } from "../../src/lib/ai/calendar.ts";
import { holidayName, holidaysWithoutHours } from "../../src/lib/ai/holidays.ts";

// Monday first. Open Monday to Saturday 9 AM to 7 PM, closed Sunday (like Auto One Motors).
const hours = [0, 1, 2, 3, 4, 5].map(() => ({ open: "09:00", close: "19:00", closed: false })).concat([{ open: "09:00", close: "19:00", closed: true }]);

test("a midnight time is read as the same hour in the day", () => {
  // Thursday, Dec 31, 2026: "12" came through as 00:00.
  assert.deepEqual(checkVisit(hours, "2026-12-31", "00:00", []), { ok: true, time: "12:00", fixed: true, why: null });
  assert.deepEqual(checkVisit(hours, "2026-12-31", "01:30", []), { ok: true, time: "13:30", fixed: true, why: null });
  assert.equal(checkVisit(hours, "2026-12-31", "00:00", []).time, "12:00");
});

test("normal times pass untouched, and slightly late ones are still booked (with a check note elsewhere)", () => {
  assert.deepEqual(checkVisit(hours, "2026-12-31", "15:00", []), { ok: true, time: "15:00", fixed: false, why: null });
  assert.equal(checkVisit(hours, "2026-12-31", "19:30", []).ok, true);
});

test("a closed day or a time far outside hours is not booked", () => {
  assert.equal(checkVisit(hours, "2026-12-27", "14:00", []).ok, false, "Sunday is closed");
  assert.equal(checkVisit(hours, "2026-12-31", "14:00", [{ date: "2026-12-31", reason: "New Year's Eve", closed: true, open: "10:00", close: "14:00" }]).ok, false);
  assert.equal(checkVisit(hours, "2026-12-31", "23:00", []).ok, false);
  assert.equal(checkVisit(hours, "2026-12-31", "06:00", []).time, "18:00", "6 AM is before opening, 6 PM fits");
  assert.equal(checkVisit(hours, "2026-12-31", "03:00", []).ok, true);
});

test("special hours decide the day", () => {
  const sp = [{ date: "2026-12-31", reason: "", closed: false, open: "10:00", close: "14:00" }];
  assert.equal(checkVisit(hours, "2026-12-31", "16:00", sp).ok, false);
  assert.equal(checkVisit(hours, "2026-12-31", "11:00", sp).ok, true);
});

test("holidays are found by date", () => {
  assert.equal(holidayName("2026-12-25"), "Christmas Day");
  assert.equal(holidayName("2026-12-31"), "New Year's Eve");
  assert.equal(holidayName("2027-01-01"), "New Year's Day");
  assert.equal(holidayName("2026-11-26"), "Thanksgiving");
  assert.equal(holidayName("2026-11-27"), null);
  assert.equal(holidayName("2026-05-25"), "Memorial Day");
  assert.equal(holidayName("2026-09-07"), "Labor Day");
  assert.equal(holidayName("2026-07-04"), "Independence Day");
  assert.equal(holidayName("2026-12-28"), null);
});

test("the holiday buttons skip days that are already saved", () => {
  const list = holidaysWithoutHours("2026-12-28", [{ date: "2027-01-01", reason: "", closed: true, open: "10:00", close: "14:00" }], 45);
  assert.deepEqual(list, [{ date: "2026-12-31", name: "New Year's Eve" }]);
});

test("the booking prompt never allows midnight", async () => {
  const { ACTIONS_SYSTEM } = await import("../../src/lib/ai/action-parse.ts");
  assert.match(ACTIONS_SYSTEM, /NEVER "00:00"/);
  assert.match(ACTIONS_SYSTEM, /"at 12" = "12:00"/);
});
