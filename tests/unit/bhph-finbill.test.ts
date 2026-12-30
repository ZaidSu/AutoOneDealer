import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, FIN_PRICE_CENTS, invoiceNumber, isPeriod, nextChargeDay, nextPeriod, periodLabel, periodsThrough, termLabel } from "../../src/lib/bhph/finbill-core.ts";

test("the finance software is $22.99 a month, charged 6 months at a time ($137.94)", () => assert.equal(FIN_PRICE_CENTS, 13794));
test("charges are 6 months apart and roll over the year", () => {
  assert.equal(nextPeriod("2027-01"), "2027-07");
  assert.equal(nextPeriod("2027-07"), "2028-01");
  assert.equal(addMonths("2027-11", 3), "2028-02");
});
test("one invoice per charge from the first one, none before it", () => {
  assert.deepEqual(periodsThrough("2027-01", "2026-12"), []);
  assert.deepEqual(periodsThrough("2027-01", "2027-06"), ["2027-01"]);
  assert.deepEqual(periodsThrough("2027-01", "2027-07"), ["2027-01", "2027-07"]);
  assert.deepEqual(periodsThrough("2027-01", "2028-02"), ["2027-01", "2027-07", "2028-01"]);
});
test("next charge is always the 1st, 6 months apart", () => {
  assert.equal(nextChargeDay("2026-12-30"), "2027-01-01", "before billing starts: the first charge day");
  assert.equal(nextChargeDay("2027-01-01"), "2027-07-01");
  assert.equal(nextChargeDay("2027-06-30"), "2027-07-01");
  assert.equal(nextChargeDay("2027-07-01"), "2028-01-01");
  assert.equal(nextChargeDay("2027-12-15"), "2028-01-01");
});
test("labels and numbers", () => {
  assert.equal(invoiceNumber("2027-01"), "AOF-2027-01");
  assert.equal(periodLabel("2027-01"), "January 2027");
  assert.equal(termLabel("2027-01"), "January 2027 to June 2027");
  assert.equal(termLabel("2027-07"), "July 2027 to December 2027");
  assert.ok(isPeriod("2027-01") && !isPeriod("2027-13") && !isPeriod("../x"));
});
