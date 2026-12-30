import assert from "node:assert/strict";
import test from "node:test";
import { addDays, change, dailySeries, daysBetween, expectedByDay, portfolio, upcoming } from "../../src/lib/bhph/dashboard-core.ts";

test("portfolio: late beats due soon, hold is its own group, closed loans are left out", () => {
  const p = portfolio([
    { state: "active", daysLate: 0, tone: "good" }, { state: "active", daysLate: 0, tone: "soon" }, { state: "active", daysLate: 5, tone: "late" },
    { state: "on_hold", daysLate: 9, tone: "hold" }, { state: "paid_off", daysLate: 0, tone: "paid" }, { state: "closed", daysLate: 0, tone: "closed" },
  ]);
  assert.deepEqual(p.map((s) => s.count), [1, 1, 1, 1]);
});
test("day helpers", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(daysBetween("2026-12-30", "2027-01-01"), ["2026-12-30", "2026-12-31", "2027-01-01"]);
});
test("expected collections come from the payment plan; collected ignores voided payments", () => {
  const terms = { startingCents: 100000, paymentCents: 25000, freq: "monthly" as const, firstDue: "2026-12-01", semimonthlyDays: [1, 15] as [number, number], behindAtStartCents: 0, behindSince: null };
  const exp = expectedByDay([{ terms, paidCents: 0, open: true }, { terms, paidCents: 0, open: false }], "2026-12-01", "2027-01-31", "2026-12-29");
  assert.equal(exp.get("2026-12-01"), 25000);
  assert.equal(exp.get("2027-01-01"), 25000);
  const s = dailySeries([{ paidOn: "2026-12-01", amountCents: 25000, voided: false }, { paidOn: "2026-12-01", amountCents: 999, voided: true }], exp, "2026-12-01", "2026-12-02");
  assert.deepEqual(s, [{ day: "2026-12-01", collectedCents: 25000, expectedCents: 25000 }, { day: "2026-12-02", collectedCents: 0, expectedCents: 0 }]);
});
test("change only shows with real earlier data", () => {
  assert.equal(change(500, 0), null);
  assert.deepEqual(change(120, 100), { text: "20% vs last month", up: true });
  assert.deepEqual(change(80, 100), { text: "20% vs last month", up: false });
});
test("upcoming: today / 7 days / 30 days, late loans are not listed", () => {
  const l = (id: string, due: string, late = 0) => ({ id, customerName: id, vehicle: "v", state: "active", daysLate: late, nextDue: due, nextCents: 100 });
  const rows = [l("a", "2026-12-29"), l("b", "2027-01-03"), l("c", "2027-02-20"), l("d", "2026-12-30", 2)];
  assert.deepEqual(upcoming(rows, "2026-12-29", 0).map((r) => r.id), ["a"]);
  assert.deepEqual(upcoming(rows, "2026-12-29", 7).map((r) => r.id), ["a", "b"]);
  assert.deepEqual(upcoming(rows, "2026-12-29", 30).map((r) => r.id), ["a", "b"]);
});
