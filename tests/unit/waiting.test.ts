import test from "node:test";
import assert from "node:assert/strict";
import { distinctPeople } from "../../src/lib/ai/waiting-core.ts";

test("a person with several drafts counts once, and company lines are never counted", () => {
  assert.equal(distinctPeople([
    { who: "p-2145550101", phone: "+12145550101" },
    { who: "p-2145550101", phone: "+12145550101" },
    { who: "p-2145550101", phone: null },
    { who: "p-8003539350", phone: "+18003539350" },
    { who: "e-abc", phone: null },
  ]), 2);
  assert.equal(distinctPeople([]), 0);
});
