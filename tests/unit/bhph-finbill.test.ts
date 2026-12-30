import { test } from "node:test";
import assert from "node:assert/strict";
import { FIN_MONTHLY_CENTS, invoiceNumber, isPeriod, nextChargeDay, nextPeriod, periodLabel, periodsThrough } from "../../src/lib/bhph/finbill-core.ts";

test("the finance software costs $20.99 a month", () => assert.equal(FIN_MONTHLY_CENTS, 2099));
test("months roll over the year", () => {
  assert.equal(nextPeriod("2027-01"), "2027-02");
  assert.equal(nextPeriod("2027-12"), "2028-01");
});
test("one invoice per month from the first bill month, none before it", () => {
  assert.deepEqual(periodsThrough("2027-01", "2026-12"), []);
  assert.deepEqual(periodsThrough("2027-01", "2027-01"), ["2027-01"]);
  assert.deepEqual(periodsThrough("2026-11", "2027-02"), ["2026-11", "2026-12", "2027-01", "2027-02"]);
});
test("next charge is always the 1st", () => {
  assert.equal(nextChargeDay("2026-12-30"), "2027-01-01", "before billing starts: the first bill day");
  assert.equal(nextChargeDay("2027-01-01"), "2027-02-01");
  assert.equal(nextChargeDay("2027-01-31"), "2027-02-01");
  assert.equal(nextChargeDay("2027-12-15"), "2028-01-01");
});
test("labels and numbers", () => {
  assert.equal(invoiceNumber("2027-01"), "AOF-2027-01");
  assert.equal(periodLabel("2027-01"), "January 2027");
  assert.ok(isPeriod("2027-01") && !isPeriod("2027-13") && !isPeriod("../x"));
});
