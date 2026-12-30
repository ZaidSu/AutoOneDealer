import { test } from "node:test";
import assert from "node:assert/strict";
import { autopayDay, consentText, nextSlot, owedNowCents, texasHour } from "../../src/lib/bhph/autopay-core.ts";
import { cardFeeCents } from "../../src/lib/bhph/fee-core.ts";

const m = (o: Partial<{ lateCents: number; daysLate: number; leftCents: number; next: { due: string; cents: number } | null }>) => ({ lateCents: 0, daysLate: 0, leftCents: 100000, next: null, ...o });

test("card fee covers Square's cost but never passes the Texas limit", () => {
  assert.equal(cardFeeCents(40000), 1000, "$400: capped at $10");
  assert.equal(cardFeeCents(10000), 1000 > Math.ceil((290 + 30) / 0.971) ? Math.ceil((290 + 30) / 0.971) : 1000);
  assert.ok(cardFeeCents(10000) <= 500 && cardFeeCents(10000) > 0);
  assert.equal(cardFeeCents(1000), 50, "never more than 5% of a small payment");
  assert.equal(cardFeeCents(40000, false), 0, "owner turned it off");
  assert.equal(cardFeeCents(0), 0);
});
test("autopay collects what is past due plus today's payment, never more than the balance", () => {
  assert.equal(owedNowCents(m({ next: { due: "2027-02-01", cents: 40000 } }), "2027-02-01"), 40000);
  assert.equal(owedNowCents(m({ next: { due: "2027-03-01", cents: 40000 } }), "2027-02-01"), 0);
  assert.equal(owedNowCents(m({ lateCents: 40000, daysLate: 1, next: { due: "2027-03-01", cents: 40000 } }), "2027-02-02"), 40000);
  assert.equal(owedNowCents(m({ leftCents: 25000, next: { due: "2027-02-01", cents: 40000 } }), "2027-02-01"), 25000);
});
test("autopay only works on day 0 (due date) and day 1 (the day after)", () => {
  assert.deepEqual(autopayDay(m({ next: { due: "2027-02-01", cents: 1 } }), "2027-02-01"), { dayNo: 0, dueOn: "2027-02-01" });
  assert.deepEqual(autopayDay(m({ lateCents: 1, daysLate: 1 }), "2027-02-02"), { dayNo: 1, dueOn: "2027-02-01" });
  assert.equal(autopayDay(m({ lateCents: 1, daysLate: 2 }), "2027-02-03"), null, "after two days staff take over");
  assert.equal(autopayDay(m({ next: { due: "2027-02-05", cents: 1 } }), "2027-02-01"), null, "not due yet");
});
test("card order: main, then backup if there is one, then give up", () => {
  assert.equal(nextSlot(true, {}), "main");
  assert.equal(nextSlot(true, { main: "failed" }), "backup");
  assert.equal(nextSlot(true, { main: "failed", backup: "failed" }), "none");
  assert.equal(nextSlot(false, { main: "failed" }), "none", "no backup card");
  assert.equal(nextSlot(true, { main: "ok" }), "wait");
  assert.equal(nextSlot(true, { main: "failed", backup: "pending" }), "wait");
  assert.equal(nextSlot(true, { main: "trying" }), "wait");
});
test("9 AM is Texas time, summer and winter", () => {
  assert.equal(texasHour(new Date("2027-01-15T15:00:00Z")), 9);
  assert.equal(texasHour(new Date("2027-07-15T14:00:00Z")), 9);
});
test("the agreement the customer ticks says the time, the fee and the free ways to pay", () => {
  const t = consentText({ paymentCents: 40000, feeCents: 1000, label: "my card" });
  assert.match(t, /9:00 AM Central/); assert.match(t, /\$400\.00/); assert.match(t, /\$10\.00/); assert.match(t, /Zelle/);
  assert.doesNotMatch(consentText({ paymentCents: 40000, feeCents: 0, label: "x" }), /processing fee/);
});
