import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseFundingEmail } from "../../src/lib/deals/funding-email.ts";
import { awaitingFunds, cleanDeal, dealTotals, type Deal } from "../../src/lib/deals/rules.ts";

const fixture = (name: string) => {
  const raw = readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8");
  const subject = /Subject: (.+?) -->/.exec(raw)![1];
  return { from: "Westlake Financial <do-not-reply@westlakefinancial.com>", subject, html: raw, text: "" };
};

test("a Westlake Funding Notice marks the deal funded, with the net check", () => {
  const f = parseFundingEmail(fixture("westlake-funding-notice.html"));
  assert.ok(f);
  assert.equal(f.status, "funded");
  assert.equal(f.lender, "Westlake");
  assert.equal(f.appNumber, "120500002");
  assert.equal(f.customerName, "Carlos Ramirez");
  assert.equal(f.vin, "1GTUUHEL6RZ154321");
  assert.equal(f.netCheck, 36472.69);
  assert.equal(f.amountFinanced, 37872.68);
  assert.equal(f.holdReason, null);
});

test("a Westlake Funding Status Notification puts the funding on hold, with why", () => {
  const f = parseFundingEmail(fixture("westlake-funding-hold.html"));
  assert.ok(f);
  assert.equal(f.status, "hold");
  assert.equal(f.appNumber, "120800001");
  assert.equal(f.customerName, "Maria Lopez Garza");
  assert.equal(f.vin, "2C3CDXHG6PH512345");
  assert.equal(f.netCheck, 24921.55);
  assert.equal(f.amountFinanced, 24456.75);
  assert.match(f.holdReason ?? "", /^Dealer Compliance Hold/);
});

test("other Westlake emails and other senders are not funding emails", () => {
  const notice = fixture("westlake-funding-notice.html");
  assert.equal(parseFundingEmail({ ...notice, subject: "BuyProgram Notification - App: 120553825 DealerCode: 100452660" }), null);
  assert.equal(parseFundingEmail({ ...notice, subject: "Missing Title: First Notice" }), null);
  assert.equal(parseFundingEmail({ ...notice, from: "someone@gmail.com" }), null);
});

test("deals: a name is needed, VINs and amounts are checked, a lender means waiting on funding", () => {
  assert.equal(cleanDeal({ customerName: " " }, { creating: true }).ok, false);
  assert.equal(cleanDeal({ customerName: "Ana Ruiz", vin: "SHORT" }, { creating: true }).ok, false);
  assert.equal(cleanDeal({ customerName: "Ana Ruiz", netCheck: "abc" as unknown as number }, { creating: true }).ok, false);
  const ok = cleanDeal({ customerName: "Ana  Ruiz", vin: "1gtuuhel6rz154321", lender: "Westlake", netCheck: "$1,234.50" as unknown as number }, { creating: true });
  assert.ok(ok.ok);
  assert.equal(ok.value.customerName, "Ana Ruiz");
  assert.equal(ok.value.vin, "1GTUUHEL6RZ154321");
  assert.equal(ok.value.netCheck, 1234.5);
  assert.equal(ok.value.funding, "waiting");
  const cash = cleanDeal({ customerName: "Ana Ruiz", lender: "Cash" }, { creating: true });
  assert.ok(cash.ok);
  assert.equal(cash.value.funding, undefined);
});

test("the dashboard numbers: not funded counts only done deals, dead deals are left out of funding", () => {
  const d = (p: Partial<Deal>): Deal => ({ id: 1, customerName: "X", customerKey: null, phone: null, vehicle: null, vin: null, stage: "working", funding: "none", lender: null, appNumber: null, amountFinanced: null, netCheck: null, holdReason: null, fundedAt: null, repId: null, notes: "", position: 0, stageAt: 0, createdBy: null, createdAt: 0, updatedAt: 0, fromEmail: false, ...p });
  const list = [d({ stage: "done", funding: "funded", netCheck: 1000 }), d({ stage: "done", funding: "hold", netCheck: 500 }), d({ stage: "done", funding: "waiting" }), d({ stage: "pending", funding: "waiting" }), d({ stage: "dead", funding: "funded", netCheck: 9 })];
  const t = dealTotals(list);
  assert.equal(t.open, 1);
  assert.equal(t.done, 3);
  assert.equal(t.dead, 1);
  assert.equal(t.funded, 1);
  assert.equal(t.fundedNet, 1000);
  assert.equal(t.awaiting, 2);
  assert.equal(t.onHold.length, 1);
  assert.equal(awaitingFunds(list[3]), false);
});
