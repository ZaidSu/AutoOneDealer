import assert from "node:assert/strict";
import test from "node:test";
import { csvCell, parseCsv, toCsv } from "../../src/lib/bhph/csv.ts";
import { aging, bucketOf, collections, monthRange } from "../../src/lib/bhph/reports-core.ts";
import { cleanEnding, parseTitlesCsv } from "../../src/lib/bhph/titles-core.ts";

test("csv: quotes, commas and formula starters are made safe", () => {
  assert.equal(csvCell('He said "hi", ok'), '"He said ""hi"", ok"');
  assert.equal(csvCell("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(csvCell("@cmd"), "'@cmd");
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell(null), "");
  assert.equal(toCsv(["a", "b"], [[1, "x,y"]]), 'a,b\r\n1,"x,y"\r\n');
});
test("csv: reads quoted fields, blank lines and Windows line ends", () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n\r\n1,2\r\n'), [["a", "b"], ["x, y", 'say "hi"'], ["1", "2"]]);
});
test("titles file: folder number, last 6 from the full VIN, bad lines reported", () => {
  const csv = "Folder,VIN ending,Year,Make,Model,Full VIN,State,Stock #,Note\n" +
    '1 On a website,002066,2021,Acura,TLX,19UUB6F51MA002066,Texas,aom138,AutoOne\n' +
    "9 Nope,111111,2020,X,Y,,Texas,,\n" +
    "4 Need full VIN,ab-12 34,,,,,,,\n";
  const r = parseTitlesCsv(csv);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].vinEnding, "002066");
  assert.equal(r.rows[0].folder, 1);
  assert.equal(r.rows[1].vinEnding, "AB1234");
  assert.equal(r.rows[1].year, null);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /Line 3/);
  assert.equal(parseTitlesCsv("a,b\n1,2").rows.length, 0);
  assert.equal(cleanEnding("x-0123456789"), "456789");
});
test("collections: voided payments and other dates are left out", () => {
  const p = [
    { paidOn: "2026-12-01", amountCents: 45000, method: "cash", takenBy: "Zach", voided: false },
    { paidOn: "2026-12-01", amountCents: 20000, method: "check", takenBy: "Steve", voided: false },
    { paidOn: "2026-12-02", amountCents: 99999, method: "cash", takenBy: "Zach", voided: true },
    { paidOn: "2026-11-30", amountCents: 1000, method: "cash", takenBy: "Zach", voided: false },
  ];
  const c = collections(p, "2026-12-01", "2026-12-31");
  assert.equal(c.totalCents, 65000);
  assert.equal(c.count, 2);
  assert.deepEqual(c.byDay, [{ key: "2026-12-01", cents: 65000, count: 2 }]);
  assert.equal(c.byMethod[0].key, "cash");
});
test("aging buckets and month range", () => {
  assert.equal(bucketOf(0), "current"); assert.equal(bucketOf(1), "d1_14"); assert.equal(bucketOf(14), "d1_14"); assert.equal(bucketOf(15), "d15_30");
  assert.equal(bucketOf(30), "d15_30"); assert.equal(bucketOf(31), "d31_60"); assert.equal(bucketOf(60), "d31_60"); assert.equal(bucketOf(61), "d61");
  const a = aging([{ daysLate: 3, lateCents: 100, leftCents: 1000 }, { daysLate: 70, lateCents: 500, leftCents: 2000 }, { daysLate: 0, lateCents: 0, leftCents: 300 }]);
  assert.equal(a.find((b) => b.id === "d1_14")!.lateCents, 100);
  assert.equal(a.find((b) => b.id === "d61")!.leftCents, 2000);
  assert.deepEqual(monthRange("2028-02-10"), { from: "2028-02-01", to: "2028-02-29" });
});
