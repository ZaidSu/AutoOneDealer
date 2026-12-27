// Update 130: two follow-ups and then silence, one failed text stops a number, and a friendly "we can work with that" isn't held.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanFollowupDays, followupDue, saidNo } from "../../src/lib/ai/followup-plan.ts";
import { riskyPromise } from "../../src/lib/ai/status-rules.ts";
import { blockingFailure, isNumberProblem } from "../../src/lib/sms/block-rules.ts";
import { explainTwilioError } from "../../src/lib/sms/twilio.ts";

const DAY = 86400_000;
const NOW = 100 * DAY;
const base = { lastInAt: null as number | null, done: [] as number[], since: 0, now: NOW, firstDays: 1, secondDays: 3 };

test("one follow-up a day after silence, never a second", () => {
  assert.equal(followupDue({ ...base, lastOutAt: NOW - 0.5 * DAY }), null);
  assert.equal(followupDue({ ...base, lastOutAt: NOW - 1.1 * DAY }), 1);
  assert.equal(followupDue({ ...base, lastOutAt: NOW - 2 * DAY, done: [NOW - 2 * DAY] }), null);
  assert.equal(followupDue({ ...base, lastOutAt: NOW - 3.1 * DAY, done: [NOW - 3.1 * DAY] }), null);
  assert.equal(followupDue({ ...base, lastOutAt: NOW - 3.1 * DAY, done: [NOW - 9 * DAY, NOW - 6 * DAY] }), null);
});

test("no follow-up while they wait on us, for old conversations, or weeks late", () => {
  assert.equal(followupDue({ ...base, lastOutAt: NOW - 2 * DAY, lastInAt: NOW - DAY }), null);
  assert.equal(followupDue({ ...base, lastOutAt: NOW - 2 * DAY, since: NOW - DAY }), null);
  assert.equal(followupDue({ ...base, lastOutAt: NOW - 20 * DAY }), null);
  assert.equal(followupDue({ ...base, lastOutAt: null }), null);
});

test("a customer who said no is recognized; ordinary answers are not", () => {
  for (const t of ["No longer interested.", "It's been in an accident, so no thanks", "With rebuilt title we are not interested.", "I already bought one", "wrong number", "please stop texting me", "ya compré otro"]) assert.ok(saidNo(t), t);
  for (const t of ["Do you guys take trade-ins?", "Friday works for me", "I'm interested, no rush", "Can you send the Carfax?", "I'll get there next week"]) assert.ok(!saidNo(t), t);
  assert.ok(!saidNo("Yes please\nOn Mon, Auto One Motors wrote:\nJust reply unsubscribe and we'll stop."), "our own quoted footer is not the customer");
});

test("follow-up days stay between 1 and 14", () => {
  assert.equal(cleanFollowupDays("2", 1), 2);
  for (const v of ["0", "99", "x", null]) assert.equal(cleanFollowupDays(v, 3), 3);
});

test("a failed text stops that number; our own account problems don't", () => {
  for (const e of [explainTwilioError(30006, ""), explainTwilioError(30003, ""), explainTwilioError(21614, ""), "Not delivered (error 30006)", "Not delivered (error 30008)", "Not delivered (error 21614)"]) assert.ok(isNumberProblem(e), e);
  for (const e of [explainTwilioError(20003, ""), explainTwilioError(30034, ""), explainTwilioError(21606, ""), "Not delivered (error 30002)", "fetch failed", "The operation was aborted due to timeout", "Twilio error 503"]) assert.ok(!isNumberProblem(e), e);
  const failed = [{ error: "Not delivered (error 30006)", at: 10 }];
  assert.ok(blockingFailure(failed, null));
  assert.ok(blockingFailure(failed, 5));
  assert.equal(blockingFailure(failed, 11), null, "they texted us afterwards, so the number works");
});

test("'we can work with that' about a car or a day goes out; about money it waits for a person", () => {
  const reply = "Perfect, we can work with that. We've got the 2025 Honda Civic Hybrid Sport at $21,995 with 3,715 miles. Friday works great. What time works best for you?";
  assert.equal(riskyPromise(reply, "Something under 30k, a Honda hybrid. I can come Friday"), null);
  assert.ok(riskyPromise("We can work with that.", "I have bad credit"));
  assert.ok(riskyPromise("We can work with that.", "I only have $1000"));
  assert.ok(riskyPromise("Sure, we can work with that.", "can you do 300 a month?"));
});

test("one follow-up in total, whether or not they ever wrote back", () => {
  const chatted = { ...base, lastInAt: NOW - 4 * DAY, lastOutAt: NOW - 3 * DAY };
  assert.equal(followupDue({ ...chatted, done: [] }), 1);
  assert.equal(followupDue({ ...chatted, done: [NOW - 2 * DAY] }), null);
  const silent = { ...base, lastInAt: null, lastOutAt: NOW - 4 * DAY };
  assert.equal(followupDue({ ...silent, done: [] }), 1);
  assert.equal(followupDue({ ...silent, done: [NOW - 3.5 * DAY] }), null);
});
