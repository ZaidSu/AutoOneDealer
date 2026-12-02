import { test } from "node:test";
import assert from "node:assert/strict";
import { allocationTotals, cleanAllocation, dateRange, isOverdue, positionBetween, type Allocation } from "../../src/lib/allocations/rules.ts";

const base: Allocation = { id: 1, title: "x", section: "pending", priority: "high", category: "Truck", units: 12, startDate: "2026-11-22", dueDate: "2026-12-04", assigneeId: null, notes: "", position: 1000, doneAt: null, createdBy: null, createdAt: 0, updatedAt: 0 };

test("saving: a name is needed, numbers and dates are checked", () => {
  assert.equal(cleanAllocation({ title: " " }, { creating: true }).ok, false);
  const ok = cleanAllocation({ title: "  Ford F-150   dealer allocation request ", section: "nope" as never, priority: "CRITICAL" as never, units: "12" as never, startDate: "2026-11-22", dueDate: "2026-12-04" }, { creating: true });
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.value.title, "Ford F-150 dealer allocation request");
    assert.equal(ok.value.section, "customers", "unknown section -> the first column");
    assert.equal(ok.value.priority, "medium", "unknown priority -> medium");
    assert.equal(ok.value.units, 12);
  }
  assert.equal(cleanAllocation({ units: -1 }, { creating: false }).ok, false);
  assert.equal(cleanAllocation({ units: 2.5 }, { creating: false }).ok, false);
  assert.equal(cleanAllocation({ startDate: "2026-12-10", dueDate: "2026-12-01" }, { creating: false }).ok, false);
  assert.equal(cleanAllocation({ dueDate: "2026-13-40" }, { creating: false }).ok, false);
  const cleared = cleanAllocation({ units: null, dueDate: "" }, { creating: false });
  assert.ok(cleared.ok && cleared.value.units === null && cleared.value.dueDate === null);
});

test("overdue: past the due date and not completed", () => {
  assert.equal(isOverdue(base, "2026-12-05"), true);
  assert.equal(isOverdue(base, "2026-12-04"), false, "due today is not overdue");
  assert.equal(isOverdue({ ...base, section: "done" }, "2026-12-05"), false);
  assert.equal(isOverdue({ ...base, dueDate: null }, "2027-01-01"), false);
});

test("date ranges read like Asana's", () => {
  assert.equal(dateRange("2026-11-22", "2026-12-04", "2026-12-02"), "Nov 22 – Dec 4");
  assert.equal(dateRange("2026-12-02", "2026-12-20", "2026-12-02"), "Today – Dec 20");
  assert.equal(dateRange("2026-11-20", "2027-02-18", "2026-12-02"), "Nov 20 – Feb 18, 2027");
  assert.equal(dateRange(null, "2026-11-20", "2026-12-02"), "Nov 20");
  assert.equal(dateRange("2026-11-27", "2026-11-30", "2026-12-02"), "Nov 27 – 30");
  assert.equal(dateRange(null, null, "2026-12-02"), "");
});

test("dashboard numbers", () => {
  const list: Allocation[] = [
    { ...base, id: 1, section: "customers", units: 24, assigneeId: 7, dueDate: "2027-02-18" },
    { ...base, id: 2, section: "pending", units: 12, dueDate: "2026-11-30" },
    { ...base, id: 3, section: "progress", units: 8, priority: "medium" },
    { ...base, id: 4, section: "done", units: 10, dueDate: "2026-11-20" },
  ];
  const t = allocationTotals(list, "2026-12-02");
  assert.equal(t.total, 4);
  assert.equal(t.completed, 1);
  assert.equal(t.incomplete, 3);
  assert.equal(t.overdue, 1, "only the pending one (due Nov 30); Dec 4 isn't here yet, and a completed one never is");
  assert.equal(t.units, 54);
  assert.deepEqual(t.bySection.map((s) => s.count), [1, 1, 1, 1]);
  assert.equal(t.byAssignee[0].count, 2, "unassigned open ones");
});

test("dropping a card between two others", () => {
  assert.equal(positionBetween(1000, 2000), 1500);
  assert.equal(positionBetween(null, 1000), 0);
  assert.equal(positionBetween(3000, null), 4000);
  assert.equal(positionBetween(null, null), 1000);
});
