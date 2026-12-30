import assert from "node:assert/strict";
import { test } from "node:test";
import { dueDate, loanStatus, previewDueDates, scheduleRows, statusWord, todayInTexas, type LoanTerms } from "../../src/lib/bhph/loan-math.ts";
import { centsFromTyped, centsFromTypedOrZero, dollars, isDay } from "../../src/lib/bhph/money.ts";

// Handoff section 13. Terms unless noted: $6,000.00 left, $500.00 monthly, first due January 5, 2027.
const terms: LoanTerms = { startingCents: 600_000, paymentCents: 50_000, firstDue: "2027-01-05", freq: "monthly" };
const c = (d: number) => d * 100;

const cases: { n: number; today: string; paid: number; behind: number; days: number; next: [string, number] | null; left: number }[] = [
  { n: 1, today: "2027-01-04", paid: 0, behind: 0, days: 0, next: ["2027-01-05", 500], left: 6000 },
  { n: 2, today: "2027-01-05", paid: 0, behind: 0, days: 0, next: ["2027-01-05", 500], left: 6000 },
  { n: 3, today: "2027-01-06", paid: 0, behind: 500, days: 1, next: ["2027-02-05", 500], left: 6000 },
  { n: 4, today: "2027-01-06", paid: 200, behind: 300, days: 1, next: ["2027-02-05", 500], left: 5800 },
  { n: 5, today: "2027-03-10", paid: 1000, behind: 500, days: 5, next: ["2027-04-05", 500], left: 5000 },
  { n: 6, today: "2027-03-10", paid: 700, behind: 800, days: 33, next: ["2027-04-05", 500], left: 5300 },
  { n: 7, today: "2027-01-06", paid: 1000, behind: 0, days: 0, next: ["2027-03-05", 500], left: 5000 },
  { n: 8, today: "2030-01-01", paid: 6000, behind: 0, days: 0, next: null, left: 0 },
];
for (const k of cases) {
  test(`money case ${k.n}`, () => {
    const s = loanStatus(terms, c(k.paid), k.today);
    assert.equal(s.lateCents, c(k.behind), "behind");
    assert.equal(s.daysLate, k.days, "days late");
    assert.equal(s.leftCents, c(k.left), "left");
    assert.deepEqual(s.next && [s.next.due, s.next.cents / 100], k.next, "next payment");
  });
}

test("case 9: monthly from January 31 keeps its day", () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => dueDate("2027-01-31", "monthly", n)), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
});
test("case 10: every 2 weeks", () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => dueDate("2027-01-01", "biweekly", n)), ["2027-01-01", "2027-01-15", "2027-01-29", "2027-02-12"]);
});
test("case 11: twice a month (1st and 15th) starting on the 15th", () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => dueDate("2027-01-15", "semimonthly", n, [1, 15])), ["2027-01-15", "2027-02-01", "2027-02-15", "2027-03-01"]);
  assert.deepEqual([0, 1, 2].map((n) => dueDate("2027-01-01", "semimonthly", n, [1, 15])), ["2027-01-01", "2027-01-15", "2027-02-01"]);
});
test("case 12: $1,200 left with $500 payments is $500, $500, $200", () => {
  const t: LoanTerms = { ...terms, startingCents: c(1200) };
  const first = loanStatus(t, 0, "2027-01-01").next;
  assert.equal(first?.cents, c(500));
  // After $1,000 paid the last payment is the short one
  assert.equal(loanStatus(t, c(1000), "2027-01-01").next?.cents, c(200));
  assert.equal(loanStatus(t, c(1200), "2027-01-01").next, null);
});
test("case 13: 11:30 PM January 5 in Texas is already January 6 in UTC, but not late", () => {
  const now = new Date("2027-01-06T05:30:00Z"); // 11:30 PM on Jan 5 in Garland
  const today = todayInTexas(now);
  assert.equal(today, "2027-01-05");
  const s = loanStatus(terms, 0, today);
  assert.equal(s.lateCents, 0);
  assert.equal(s.daysLate, 0);
});
test("case 14: a voided payment puts everything back (the caller leaves it out of the paid total)", () => {
  const before = loanStatus(terms, 0, "2027-01-20");
  const withPayment = loanStatus(terms, c(500), "2027-01-20");
  const afterVoid = loanStatus(terms, 0, "2027-01-20");
  assert.notDeepEqual(withPayment, before);
  assert.deepEqual(afterVoid, before);
});

test("loan added already behind counts days late from the 'behind since' day", () => {
  const t: LoanTerms = { startingCents: c(3000), paymentCents: c(500), firstDue: "2027-02-01", freq: "monthly", behindAtStartCents: c(1000), behindSince: "2026-12-01" };
  const s = loanStatus(t, 0, "2027-01-01");
  assert.equal(s.lateCents, c(1000));
  assert.equal(s.daysLate, 31);
  assert.equal(s.next?.due, "2027-02-01");
  // A part payment lowers what is behind but does not reset days late until the oldest is fully covered
  const part = loanStatus(t, c(400), "2027-01-01");
  assert.equal(part.lateCents, c(600));
  assert.equal(part.daysLate, 31);
  const full = loanStatus(t, c(1000), "2027-01-01");
  assert.equal(full.lateCents, 0);
  assert.equal(full.daysLate, 0);
});
test("behind at start needs a 'behind since' day", () => {
  assert.throws(() => loanStatus({ ...terms, behindAtStartCents: 100 }, 0, "2027-01-01"));
});
test("paying early covers future due dates", () => {
  const s = loanStatus(terms, c(1500), "2027-01-06");
  assert.equal(s.lateCents, 0);
  assert.equal(s.next?.due, "2027-04-05");
});
test("a loan with a bad payment amount is refused, not looped forever", () => {
  assert.throws(() => loanStatus({ ...terms, paymentCents: 0 }, 0, "2027-01-01"));
});
test("an adjustment that lowers the balance shortens the schedule", () => {
  const s = loanStatus({ ...terms, startingCents: c(6000) - c(500) }, 0, "2027-01-01");
  assert.equal(s.leftCents, c(5500));
});

test("status words always come with the color", () => {
  const today = "2027-01-10";
  const late = loanStatus(terms, 0, today);
  assert.deepEqual(statusWord("active", late, today), { word: "5 days late", tone: "late" });
  assert.equal(statusWord("active", loanStatus(terms, 0, "2027-01-06"), "2027-01-06").word, "1 day late");
  assert.deepEqual(statusWord("active", loanStatus(terms, c(500), "2027-01-31"), "2027-01-31"), { word: "On time", tone: "good" }); // next due Feb 5 is 5 days away
});
test("status words: on time, due soon, paid off, on hold", () => {
  const t = (today: string, paid = 0) => statusWord("active", loanStatus(terms, paid, today), today);
  assert.deepEqual(t("2027-01-01"), { word: "On time", tone: "good" }); // due in 4 days
  assert.deepEqual(t("2027-01-02"), { word: "Due soon", tone: "soon" }); // due in 3 days
  assert.deepEqual(t("2027-01-05"), { word: "Due soon", tone: "soon" }); // due today is not late
  assert.equal(statusWord("paid_off", loanStatus(terms, c(6000), "2027-06-01"), "2027-06-01").word, "Paid off");
  assert.equal(statusWord("active", loanStatus(terms, c(6000), "2027-06-01"), "2027-06-01").word, "Paid off, title not released");
  assert.equal(statusWord("on_hold", loanStatus(terms, 0, "2027-06-01"), "2027-06-01").word, "On hold");
});

test("preview shows the next 5 due dates", () => {
  assert.deepEqual(previewDueDates("2027-01-05", "monthly", undefined), ["2027-01-05", "2027-02-05", "2027-03-05", "2027-04-05", "2027-05-05"]);
});

test("typed dollars become cents, junk is refused", () => {
  assert.equal(centsFromTyped("450"), 45000);
  assert.equal(centsFromTyped("$1,200.50"), 120050);
  assert.equal(centsFromTyped("11.5"), 1150);
  for (const bad of ["", "0", "-5", "abc", "1.234", "1e3", "5000000", null, undefined]) assert.equal(centsFromTyped(bad), null, String(bad));
  assert.equal(centsFromTypedOrZero(""), 0);
  assert.equal(centsFromTypedOrZero("0.00"), 0);
  assert.equal(centsFromTypedOrZero("12"), 1200);
  assert.equal(centsFromTypedOrZero("x"), null);
});
test("dollars and days", () => {
  assert.equal(dollars(45000), "$450.00");
  assert.equal(dollars(123456789), "$1,234,567.89");
  assert.equal(dollars(5), "$0.05");
  assert.equal(isDay("2027-02-29"), false);
  assert.equal(isDay("2027-02-28"), true);
  assert.equal(isDay("nope"), false);
});

test("schedule rows: paid, late, due today, upcoming, and the short last payment", () => {
  const t: LoanTerms = { startingCents: c(1200), paymentCents: c(500), firstDue: "2027-01-05", freq: "monthly" };
  const rows = scheduleRows(t, c(500), "2027-02-05");
  assert.deepEqual(rows.map((r) => [r.due, r.cents / 100, r.state]), [["2027-01-05", 500, "paid"], ["2027-02-05", 500, "due"], ["2027-03-05", 200, "upcoming"]]);
  const late = scheduleRows(t, c(200), "2027-01-20");
  assert.equal(late[0].state, "late");
  assert.equal(late[0].paidCents, c(200));
  assert.deepEqual(scheduleRows(t, 0, "2027-01-01").map((r) => r.state), ["upcoming", "upcoming", "upcoming"]);
});
