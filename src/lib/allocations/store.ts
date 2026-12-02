// Saving and reading allocation requests (table `allocations`).
import { readyDb } from "@/lib/db";
import { positionBetween, sectionOf, priorityOf, type Allocation, type AllocationInput, type SectionId } from "./rules";

const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)) : null);
const toAllocation = (r: Record<string, unknown>): Allocation => ({
  id: Number(r.id), title: String(r.title ?? ""), section: sectionOf(r.section), priority: priorityOf(r.priority),
  category: (r.category as string) ?? null, units: r.units === null || r.units === undefined ? null : Number(r.units),
  startDate: day(r.start_date), dueDate: day(r.due_date), assigneeId: r.assignee_id === null || r.assignee_id === undefined ? null : Number(r.assignee_id),
  notes: String(r.notes ?? ""), position: Number(r.position ?? 0), doneAt: r.done_at ? new Date(r.done_at as string).getTime() : null,
  createdBy: (r.created_by as string) ?? null, createdAt: new Date(r.created_at as string).getTime(), updatedAt: new Date(r.updated_at as string).getTime(),
});

export async function listAllocations(): Promise<Allocation[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select * from allocations order by section, position, id limit 1000`;
  return rows.map(toAllocation);
}

export async function createAllocation(v: AllocationInput, by: string): Promise<Allocation> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const section = sectionOf(v.section);
  const [last] = await sql`select max(position) as p from allocations where section = ${section}`;
  const position = positionBetween(last?.p === null || last?.p === undefined ? null : Number(last.p), null);
  const [row] = await sql`insert into allocations (title, section, priority, category, units, start_date, due_date, assignee_id, notes, position, done_at, created_by)
    values (${v.title!}, ${section}, ${priorityOf(v.priority)}, ${v.category ?? null}, ${v.units ?? null}, ${v.startDate ?? null}, ${v.dueDate ?? null},
            ${v.assigneeId ?? null}, ${v.notes ?? ""}, ${position}, ${section === "done" ? new Date() : null}, ${by})
    returning *`;
  return toAllocation(row);
}

export async function updateAllocation(id: number, v: AllocationInput): Promise<Allocation | null> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const [cur] = await sql`select * from allocations where id = ${id}`;
  if (!cur) return null;
  const next = { ...toAllocation(cur), ...v };
  const movedSection = v.section !== undefined && v.section !== cur.section;
  let position = Number(cur.position);
  if (movedSection) {
    const [last] = await sql`select max(position) as p from allocations where section = ${next.section}`;
    position = positionBetween(last?.p === null || last?.p === undefined ? null : Number(last.p), null);
  }
  const [row] = await sql`update allocations set title = ${next.title}, section = ${next.section}, priority = ${next.priority}, category = ${next.category},
      units = ${next.units}, start_date = ${next.startDate}, due_date = ${next.dueDate}, assignee_id = ${next.assigneeId}, notes = ${next.notes},
      position = ${position}, done_at = ${next.section === "done" ? (cur.done_at ?? new Date()) : null}, updated_at = now()
    where id = ${id} returning *`;
  return row ? toAllocation(row) : null;
}

/** Drag and drop: put the card in `section`, between the cards `beforeId` and `afterId` (either can be missing). */
export async function moveAllocation(id: number, section: SectionId, beforeId: number | null, afterId: number | null): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const ids = [beforeId, afterId].filter((x): x is number => Number.isInteger(x));
  const near = ids.length ? await sql`select id, position from allocations where id = any(${ids}) and section = ${section}` : [];
  const pos = (x: number | null) => { const r = near.find((n) => Number(n.id) === x); return r ? Number(r.position) : null; };
  let position = positionBetween(pos(beforeId), pos(afterId));
  if (pos(beforeId) === null && pos(afterId) === null) {
    const [last] = await sql`select max(position) as p from allocations where section = ${section} and id <> ${id}`;
    position = positionBetween(last?.p === null || last?.p === undefined ? null : Number(last.p), null);
  }
  const rows = await sql`update allocations set section = ${section}, position = ${position},
      done_at = case when ${section} = 'done' then coalesce(done_at, now()) else null end, updated_at = now()
    where id = ${id} returning id`;
  return rows.length > 0;
}

export async function deleteAllocation(id: number): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  return (await sql`delete from allocations where id = ${id} returning id`).length > 0;
}
