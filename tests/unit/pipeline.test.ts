import assert from "node:assert/strict";
import { test } from "node:test";
import { checkReason, describeEvent, isOverdue, pipelineTotals, rangeStart, sortColumn, type PipelineCard, type PipelineEvent } from "../../src/lib/pipeline/rules.ts";

const H = 3600_000;
const now = Date.UTC(2026, 11, 3, 18);
const card = (p: Partial<PipelineCard>): PipelineCard => ({ key: "k", name: "Ana", phone: null, email: null, vehicle: null, source: null, nextVisit: null, link: null, repId: null, stage: "follow_up", reason: null, deadReason: null, enteredAt: now, stageAt: now, lastFollowedAt: null, lastFollowedBy: null, followUps: 0, movedBy: null, ...p });
const ev = (p: Partial<PipelineEvent>): PipelineEvent => ({ id: 1, key: "k", name: "Ana", kind: "moved", fromStage: null, toStage: null, reason: null, by: "Hasan", at: now, ...p });

test("every move needs a reason; a dead deal says why", () => {
  assert.equal(checkReason("dead", "").ok, false);
  assert.match((checkReason("dead", " ") as { error: string }).error, /dead deal/);
  assert.equal(checkReason("follow_up", "no").ok, false);
  const ok = checkReason("dead", "  Doesn't want a   rebuilt title ");
  assert.ok(ok.ok && ok.reason === "Doesn't want a rebuilt title");
});

test("waiting too long: urgent after 4 hours, follow up after a day, a follow-up resets the clock", () => {
  assert.equal(isOverdue(card({ stage: "urgent", stageAt: now - 5 * H }), now), true);
  assert.equal(isOverdue(card({ stage: "urgent", stageAt: now - 3 * H }), now), false);
  assert.equal(isOverdue(card({ stage: "follow_up", stageAt: now - 30 * H }), now), true);
  assert.equal(isOverdue(card({ stage: "follow_up", stageAt: now - 30 * H, lastFollowedAt: now - 2 * H }), now), false);
  assert.equal(isOverdue(card({ stage: "appointment", stageAt: now - 300 * H }), now), false);
});

test("follow-up columns put whoever waited longest first; others newest first", () => {
  const a = card({ key: "a", stageAt: now - 10 * H }), b = card({ key: "b", stageAt: now - 2 * H }), c = card({ key: "c", stageAt: now - 20 * H, lastFollowedAt: now - H });
  assert.deepEqual(sortColumn("follow_up", [b, c, a]).map((x) => x.key), ["a", "b", "c"]);
  assert.deepEqual(sortColumn("purchased", [a, b]).map((x) => x.key), ["b", "a"]);
});

test("the dashboard counts who did what in the time range, and why deals died", () => {
  const events = [
    ev({ kind: "followed_up", by: "Hasan", at: now - H }),
    ev({ kind: "followed_up", by: "Hasan", at: now - 2 * H }),
    ev({ kind: "moved", toStage: "dead", reason: "Doesn't want a rebuilt title", by: "Diego", at: now - 3 * H }),
    ev({ kind: "moved", toStage: "purchased", by: "Hasan", at: now - 4 * H }),
    ev({ kind: "moved", toStage: "dead", reason: "Price too high", by: "Hasan", at: now - 40 * 24 * H }), // outside 30 days
    ev({ kind: "added", toStage: "follow_up", by: "AutoDash", at: now - H }),
  ];
  const cards = [card({ key: "a", enteredAt: now - H }), card({ key: "b", enteredAt: now - 50 * 24 * H, stage: "purchased" })];
  const t = pipelineTotals(cards, events, rangeStart("30d", now));
  assert.equal(t.followUps, 2);
  assert.equal(t.purchased, 1);
  assert.equal(t.dead, 1);
  assert.equal(t.added, 1);
  assert.equal(t.closeRate, 50);
  assert.deepEqual(t.people.map((p) => [p.name, p.followUps, p.moves]), [["Hasan", 2, 1], ["Diego", 0, 1]]);
  assert.deepEqual(t.deadReasons, [{ reason: "Doesn't want a rebuilt title", count: 1 }]);
  assert.equal(rangeStart("all", now), 0);
});

test("history lines read like plain English", () => {
  assert.equal(describeEvent(ev({ kind: "moved", toStage: "dead", reason: "Price too high", by: "Diego" })), "Diego moved Ana to Dead deal: Price too high");
  assert.equal(describeEvent(ev({ kind: "followed_up", reason: "Left a voicemail", by: "Hasan" })), "Hasan followed up with Ana: Left a voicemail");
  assert.equal(describeEvent(ev({ kind: "added", toStage: "follow_up", reason: "New lead from CarGurus", by: "AutoDash" })), "New customer Ana: New lead from CarGurus");
  assert.equal(describeEvent(ev({ kind: "followed_up", reason: "Texted them", by: "Hasan" }), false), "Hasan followed up with them: Texted them");
});

test("the columns are Follow up, Urgent follow-up, Appointment, Purchased, Dead deal; old New and Interested cards read as Follow up", async () => {
  const { STAGES, stageOf } = await import("../../src/lib/pipeline/rules.ts");
  assert.deepEqual(STAGES.map((s) => s.label), ["Follow up", "Urgent follow-up", "Appointment", "Purchased", "Dead deal"]);
  assert.equal(stageOf("interested"), "follow_up");
  assert.equal(stageOf("new"), "follow_up");
});

test("appointments are sorted by the next visit", () => {
  const a = card({ key: "a", stage: "appointment", nextVisit: now + 5 * H }), b = card({ key: "b", stage: "appointment", nextVisit: now + H }), c = card({ key: "c", stage: "appointment", nextVisit: null });
  assert.deepEqual(sortColumn("appointment", [a, c, b]).map((x) => x.key), ["b", "a", "c"]);
});

test("the AI counts as someone on the team in Who did what; AutoDash bookkeeping doesn't", () => {
  const t = pipelineTotals([], [ev({ kind: "moved", toStage: "appointment", by: "AI" }), ev({ kind: "added", toStage: "follow_up", by: "AutoDash" })], 0);
  assert.deepEqual(t.people.map((p) => p.name), ["AI"]);
});
