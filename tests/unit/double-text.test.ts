import assert from "node:assert/strict";
import { test } from "node:test";
import { alsoAskedNote, autoTextAllowed } from "../../src/lib/sms/double-text.ts";
import { FINANCING_ASK, riskyPromise } from "../../src/lib/ai/status-rules.ts";
import { PICTURE_TEXT, isBlankText } from "../../src/lib/ai/reply-guard.ts";

test("a quiet customer gets a first text and ONE follow-up, never a second first text", () => {
  assert.deepEqual(autoTextAllowed("first", 0), { ok: true });
  // Mohammad: asked about the Camry, was texted, then asked about the Corolla 10 minutes later and was texted AGAIN.
  assert.equal(autoTextAllowed("first", 1).ok, false);
  assert.equal(autoTextAllowed("first", 2).ok, false);
  assert.deepEqual(autoTextAllowed("followup", 1), { ok: true });
  assert.equal(autoTextAllowed("followup", 2).ok, false);
  assert.equal(autoTextAllowed("followup", 3).ok, false);
});

test("answers to a customer who wrote, and the after-purchase text, are never blocked", () => {
  for (const n of [0, 1, 2, 5]) {
    assert.deepEqual(autoTextAllowed("reply", n), { ok: true });
    assert.deepEqual(autoTextAllowed("purchase", n), { ok: true });
  }
});

test("the note for a second inquiry names the car and the site", () => {
  assert.match(alsoAskedNote("2026 Toyota Corolla LE", "Autotrader"), /Also asked about 2026 Toyota Corolla LE \(Autotrader\)\. Not texted again/);
  assert.match(alsoAskedNote(null, null), /another car/);
});

test("financing talk must be handed to a sales rep, not answered or pushed toward finalizing", () => {
  // Kevin's real conversation: the AI answered about the lender, then asked him to come in and "finalize things".
  const asked1 = "Yes I just got pre approved wanted to know about the down payment";
  const asked2 = "They said 1900 for down payment";
  const held = [
    ["That's great news on the pre-approval! The down payment will depend on the lender's requirements and your credit profile. Want to set a time to come by?", asked1],
    ["Awesome, that's good info to have. When can you come by to see the CT6 and finalize things?", asked2],
    ["Perfect, 1900 down works. When can you come in?", asked2],
  ];
  for (const [t, a] of held) assert.ok(riskyPromise(t, a, { financeHandoff: true }), t);
  const fine = [
    ["Thanks for letting me know, Kevin! I'll have a sales rep reach out to talk through your pre-approval and the down payment.", asked1],
    ["Got it, thank you. I'll pass that along to the sales rep so it's ready when they reach out.", asked2],
    ["Gracias, un representante le contactará sobre su pre-aprobación.", "Ya tengo pre-aprobación, cuánto es el enganche?"],
  ];
  for (const [t, a] of fine) assert.equal(riskyPromise(t, a, { financeHandoff: true }), null, t);
});

test("the financing check only runs where it is asked for, and not for ordinary questions", () => {
  assert.equal(riskyPromise("Perfect, 1900 down works. When can you come in?", "They said 1900 for down payment"), null);
  for (const a of ["Is the Camry still available?", "Can I come Saturday at 2?", "What's the mileage on the Corolla?", "Does it have a sunroof"]) {
    assert.equal(FINANCING_ASK.test(a), false, a);
    assert.equal(riskyPromise("Yes, it's available. When would you like to come see it?", a, { financeHandoff: true }), null, a);
  }
  for (const a of ["I got pre approved", "what's the monthly payment", "is there financing", "I can put 2000 down", "they said 1900 down", "I have a loan from my bank", "bad credit ok?"]) assert.ok(FINANCING_ASK.test(a), a);
});

test("a picture with no words is shown as such and left for the team", () => {
  assert.equal(isBlankText(""), true);
  assert.equal(isBlankText(PICTURE_TEXT), true);
  assert.equal(isBlankText("Here is my pre approval"), false);
});
