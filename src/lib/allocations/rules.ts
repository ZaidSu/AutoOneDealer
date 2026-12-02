// Allocations (Inventory -> Allocations): requests for cars the dealership needs to get, move, or sort out, on a board
// like the one the manager used in Asana. Pure (no project imports), so it is unit tested.

export const SECTIONS = [
  { id: "customers", label: "Customers" },
  { id: "pending", label: "Pending requests" },
  { id: "progress", label: "In progress" },
  { id: "done", label: "Completed" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

export const PRIORITIES = [
  { id: "low", label: "Low", bg: "#d5ecdf", fg: "#1f6b45" },
  { id: "medium", label: "Medium", bg: "#f8e7a5", fg: "#7a5b00" },
  { id: "high", label: "High", bg: "#f9cfa4", fg: "#8f4500" },
  { id: "critical", label: "Critical", bg: "#f5b5b5", fg: "#9b1c1c" },
] as const;
export type PriorityId = (typeof PRIORITIES)[number]["id"];

export const CATEGORIES = [
  { id: "Economy", bg: "#d3e3fb", fg: "#24539e" },
  { id: "Midsize", bg: "#cdeeea", fg: "#18695f" },
  { id: "Full-size", bg: "#dfe7f0", fg: "#3d5266" },
  { id: "SUV", bg: "#e4dcf7", fg: "#5534a5" },
  { id: "Truck", bg: "#dededd", fg: "#454543" },
  { id: "Luxury", bg: "#efd6f4", fg: "#7d2b93" },
  { id: "Sports", bg: "#fbd9d9", fg: "#9b2222" },
  { id: "Van", bg: "#f6e4cf", fg: "#80501b" },
] as const;

export type Allocation = {
  id: number; title: string; section: SectionId; priority: PriorityId; category: string | null; units: number | null;
  startDate: string | null; dueDate: string | null; assigneeId: number | null; notes: string; position: number; doneAt: number | null;
  createdBy: string | null; createdAt: number; updatedAt: number;
};
export type AllocationInput = Partial<Pick<Allocation, "title" | "section" | "priority" | "category" | "units" | "startDate" | "dueDate" | "assigneeId" | "notes">>;

const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));
export const sectionOf = (v: unknown): SectionId => (SECTIONS.find((s) => s.id === v)?.id ?? "customers");
export const priorityOf = (v: unknown): PriorityId => (PRIORITIES.find((p) => p.id === v)?.id ?? "medium");
export const priorityStyle = (id: string) => PRIORITIES.find((p) => p.id === id) ?? PRIORITIES[1];
export const categoryStyle = (id: string | null) => CATEGORIES.find((c) => c.id.toLowerCase() === String(id ?? "").toLowerCase()) ?? { id: id ?? "", bg: "#ececeb", fg: "#55524f" };

/** What a person typed, made safe to save. Returns an error message instead when it can't be saved. */
export function cleanAllocation(input: AllocationInput, opts: { creating: boolean }): { ok: true; value: AllocationInput } | { ok: false; error: string } {
  const out: AllocationInput = {};
  if (input.title !== undefined || opts.creating) {
    const title = String(input.title ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (title.length < 2) return { ok: false, error: "Give it a name, like \"Ford F-150 dealer allocation request\"." };
    out.title = title;
  }
  if (input.section !== undefined) out.section = sectionOf(input.section);
  if (input.priority !== undefined) out.priority = priorityOf(input.priority);
  if (input.category !== undefined) out.category = String(input.category ?? "").trim().slice(0, 40) || null;
  if (input.units !== undefined) {
    if (input.units === null || String(input.units).trim() === "") out.units = null;
    else {
      const n = Number(input.units);
      if (!Number.isInteger(n) || n < 0 || n > 10_000) return { ok: false, error: "Units has to be a whole number from 0 to 10,000." };
      out.units = n;
    }
  }
  for (const k of ["startDate", "dueDate"] as const) {
    if (input[k] === undefined) continue;
    const v = input[k];
    if (v === null || v === "") { out[k] = null; continue; }
    if (!isDay(v)) return { ok: false, error: "A date isn't valid." };
    out[k] = v;
  }
  const start = out.startDate ?? input.startDate ?? null;
  const due = out.dueDate ?? input.dueDate ?? null;
  if (isDay(start) && isDay(due) && start > due) return { ok: false, error: "The start date is after the due date." };
  if (input.assigneeId !== undefined) out.assigneeId = input.assigneeId === null || input.assigneeId === undefined || String(input.assigneeId) === "" ? null : Number(input.assigneeId) || null;
  if (input.notes !== undefined) out.notes = String(input.notes ?? "").slice(0, 4000);
  return { ok: true, value: out };
}

export const isDone = (a: Pick<Allocation, "section">) => a.section === "done";
/** Past its due date and not completed. `today` is YYYY-MM-DD in Dallas. */
export const isOverdue = (a: Pick<Allocation, "section" | "dueDate">, today: string) => !isDone(a) && Boolean(a.dueDate) && a.dueDate! < today;

/** "Nov 22 – Dec 4", "Today – Dec 20", "Nov 20, 2026 – Feb 18, 2027" (the year shows only when it isn't this year). */
export function dateRange(start: string | null, due: string | null, today: string): string {
  const year = today.slice(0, 4);
  const one = (d: string) => {
    if (d === today) return "Today";
    const dt = new Date(`${d}T12:00:00Z`);
    const md = dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    return d.slice(0, 4) === year ? md : `${md}, ${d.slice(0, 4)}`;
  };
  if (start && due) {
    if (start === due) return one(due);
    // Same month and year: "Nov 27 – 30", like Asana.
    if (start !== today && due !== today && start.slice(0, 7) === due.slice(0, 7)) return `${one(start)} – ${Number(due.slice(8, 10))}${due.slice(0, 4) === year ? "" : `, ${due.slice(0, 4)}`}`;
    return `${one(start)} – ${one(due)}`;
  }
  if (due) return one(due);
  if (start) return `From ${one(start)}`;
  return "";
}

/** The numbers on the Dashboard view. */
export function allocationTotals(list: Allocation[], today: string) {
  const bySection = SECTIONS.map((s) => ({ ...s, count: list.filter((a) => a.section === s.id).length, units: list.filter((a) => a.section === s.id).reduce((n, a) => n + (a.units ?? 0), 0) }));
  const open = list.filter((a) => !isDone(a));
  const byAssignee = new Map<number | null, number>();
  for (const a of open) byAssignee.set(a.assigneeId, (byAssignee.get(a.assigneeId) ?? 0) + 1);
  const byPriority = PRIORITIES.map((p) => ({ ...p, count: open.filter((a) => a.priority === p.id).length }));
  return {
    total: list.length,
    completed: list.filter(isDone).length,
    incomplete: open.length,
    overdue: open.filter((a) => isOverdue(a, today)).length,
    units: list.reduce((n, a) => n + (a.units ?? 0), 0),
    openUnits: open.reduce((n, a) => n + (a.units ?? 0), 0),
    bySection, byPriority,
    byAssignee: [...byAssignee.entries()].map(([assigneeId, count]) => ({ assigneeId, count })).sort((x, y) => y.count - x.count),
  };
}

/** Where a card dropped between two others goes (positions are numbers, so only the moved card changes). */
export function positionBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 1000;
  if (before === null) return after! - 1000;
  if (after === null) return before + 1000;
  return (before + after) / 2;
}
