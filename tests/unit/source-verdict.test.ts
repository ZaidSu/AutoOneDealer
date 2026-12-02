import { test } from "node:test";
import assert from "node:assert/strict";
import { costForDays, judgeSources } from "../../src/lib/crm/source-verdict.ts";

const row = (source: string, people: number, answered: number, visits: number, sold: number, reachable = people) => ({ source, people, reachable, answered, visits, sold });

test("each source gets a plain call: keep, watch, think about dropping, or too early", () => {
  const out = judgeSources([
    row("Cars.com", 60, 20, 8, 4),
    row("CarGurus", 40, 15, 3, 0),
    row("Carfax", 30, 10, 2, 1),
    row("OfferUp", 50, 3, 0, 0),
    row("Edmunds CarCode", 3, 1, 0, 0),
    row("Facebook", 20, 6, 0, 0, 8),
    row("Not known", 12, 4, 1, 1),
  ], { "Cars.com": 1000, CarGurus: 800, Carfax: 600 }, 30);
  const v = (s: string) => out.find((r) => r.source === s)!.verdict;
  assert.equal(v("Cars.com").tone, "keep");
  assert.match(v("Cars.com").why, /4 sales from 60 people, \$\d+ per sale/);
  assert.equal(v("CarGurus").tone, "drop");
  assert.match(v("CarGurus").why, /spent and 40 people, but no sales yet \(3 came in\)/);
  assert.equal(v("Carfax").tone, "watch", "a sale, but far more per sale than the others");
  assert.equal(v("OfferUp").label, "Few answer back");
  assert.equal(v("Edmunds CarCode").tone, "early");
  assert.equal(v("Facebook").label, "Many can't be reached");
  assert.equal(v("Not known").label, "Source not known");
  assert.equal(out[0].source, "Cars.com", "most sales first");
});

test("costs: monthly cost turns into the cost for the date range; none set means no cost numbers", () => {
  assert.equal(Math.round(costForDays(1000, 30.44)!), 1000);
  assert.equal(costForDays(0, 30), null);
  assert.equal(costForDays(undefined, 30), null);
  const [free] = judgeSources([row("OfferUp", 20, 8, 0, 2)], {}, 30);
  assert.equal(free.cost, null);
  assert.equal(free.costPerSale, null);
  assert.equal(free.verdict.tone, "keep");
  assert.match(free.verdict.why, /Add what it costs/);
});

test("a short date range is always too early to call", () => {
  const [r] = judgeSources([row("Cars.com", 40, 10, 2, 0)], { "Cars.com": 1000 }, 7);
  assert.equal(r.verdict.tone, "early");
});
