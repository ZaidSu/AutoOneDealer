// Paper titles: reading and saving. A title is never deleted; it moves between folders, goes out, comes back, and is released.
import type { Sql, TransactionSql } from "postgres";
import { readyDb } from "@/lib/db";
import { OUT_TOO_LONG_DAYS, folderName, type TitleImportRow } from "./titles-core";

export type Title = {
  id: string; vin: string | null; vinEnding: string; year: number | null; make: string | null; model: string | null; state: string | null; brand: string | null;
  stockNumber: string | null; folder: number; note: string | null; ownerOnTitle: string | null; lienholder: string | null;
  checkedOutTo: string | null; checkedOutAt: number | null; checkedOutReason: string | null; releasedOn: string | null; releasedTo: string | null;
  loanId: string | null; loanCustomer: string | null; outDays: number | null;
};
export type TitleEvent = { id: number; event: string; detail: string | null; actor: string | null; createdAt: number };

type Row = Record<string, unknown>;
const ms = (v: unknown) => new Date(v as string).getTime();
const TITLE_SELECT = (sql: Sql) => sql`
  select t.id, t.vin, t.vin_ending, t.year, t.make, t.model, t.state, t.brand, t.stock_number, t.folder, t.note, t.owner_on_title, t.lienholder,
    t.checked_out_to, t.checked_out_at, t.checked_out_reason, t.released_on::text as released_on, t.released_to,
    l.id as loan_id, l.customer_name as loan_customer
  from bhph_titles t
  left join lateral (
    select id, customer_name from bhph_loans
    where status in ('active','on_hold') and ((t.vin is not null and vin = t.vin) or ((vin is null or t.vin is null) and vin_ending = t.vin_ending))
    order by created_at desc limit 1
  ) l on true`;

function toTitle(r: Row, now: number): Title {
  const out = r.checked_out_at ? ms(r.checked_out_at) : null;
  return {
    id: r.id as string, vin: (r.vin as string) ?? null, vinEnding: r.vin_ending as string, year: (r.year as number) ?? null, make: (r.make as string) ?? null,
    model: (r.model as string) ?? null, state: (r.state as string) ?? null, brand: (r.brand as string) ?? null, stockNumber: (r.stock_number as string) ?? null,
    folder: Number(r.folder), note: (r.note as string) ?? null, ownerOnTitle: (r.owner_on_title as string) ?? null, lienholder: (r.lienholder as string) ?? null,
    checkedOutTo: (r.checked_out_to as string) ?? null, checkedOutAt: out, checkedOutReason: (r.checked_out_reason as string) ?? null,
    releasedOn: (r.released_on as string) ?? null, releasedTo: (r.released_to as string) ?? null,
    loanId: (r.loan_id as string) ?? null, loanCustomer: (r.loan_customer as string) ?? null,
    outDays: out ? Math.floor((now - out) / 86_400_000) : null,
  };
}

export async function listTitles(now = Date.now()): Promise<Title[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`${TITLE_SELECT(sql)} order by t.folder, t.vin_ending`;
  return rows.map((r) => toTitle(r, now));
}

export async function getTitle(id: string, now = Date.now()): Promise<{ title: Title; events: TitleEvent[] } | null> {
  const sql = await readyDb();
  if (!sql || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await sql`${TITLE_SELECT(sql)} where t.id = ${id}`;
  if (!row) return null;
  const ev = await sql`select id, event, detail, actor, created_at from bhph_title_events where title_id = ${id} order by created_at desc, id desc limit 200`;
  return { title: toTitle(row, now), events: ev.map((e) => ({ id: Number(e.id), event: e.event as string, detail: (e.detail as string) ?? null, actor: (e.actor as string) ?? null, createdAt: ms(e.created_at) })) };
}

async function log(tx: Sql | TransactionSql, titleId: string, event: string, detail: string | null, actor: string) {
  await tx`insert into bhph_title_events (title_id, event, detail, actor) values (${titleId}, ${event}, ${detail}, ${actor})`;
}

export type TitleInput = { vin: string | null; vinEnding: string; year: number | null; make: string | null; model: string | null; state: string | null; brand: string | null; stockNumber: string | null; folder: number; note: string | null; ownerOnTitle: string | null; lienholder: string | null };

export async function addTitle(t: TitleInput, by: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  if (t.vin) {
    const [dup] = await sql`select id from bhph_titles where vin = ${t.vin}`;
    if (dup) return { ok: false, error: "A title with that VIN is already filed." };
  }
  const id = await sql.begin(async (tx) => {
    const [row] = await tx`insert into bhph_titles (vin, vin_ending, year, make, model, state, brand, stock_number, folder, note, owner_on_title, lienholder)
      values (${t.vin}, ${t.vinEnding}, ${t.year}, ${t.make}, ${t.model}, ${t.state}, ${t.brand}, ${t.stockNumber}, ${t.folder}, ${t.note}, ${t.ownerOnTitle}, ${t.lienholder}) returning id`;
    await log(tx, row.id as string, "added", `Filed in folder ${t.folder} (${folderName(t.folder)})`, by);
    return row.id as string;
  });
  return { ok: true, id };
}

/** Reads the titles file. A title already filed (same full VIN, or same last 6 and stock number) is skipped, so running it twice adds nothing. */
export async function importTitles(rows: TitleImportRow[], by: string): Promise<{ added: number; skipped: number }> {
  const sql = await readyDb();
  if (!sql) return { added: 0, skipped: rows.length };
  return sql.begin(async (tx) => {
    let added = 0, skipped = 0;
    for (const r of rows) {
      const [dup] = r.vin
        ? await tx`select id from bhph_titles where vin = ${r.vin}`
        : await tx`select id from bhph_titles where vin is null and vin_ending = ${r.vinEnding} and coalesce(stock_number, '') = ${r.stockNumber ?? ""}`;
      if (dup) { skipped++; continue; }
      const [row] = await tx`insert into bhph_titles (vin, vin_ending, year, make, model, state, stock_number, folder, note)
        values (${r.vin}, ${r.vinEnding}, ${r.year}, ${r.make}, ${r.model}, ${r.state}, ${r.stockNumber}, ${r.folder}, ${r.note}) returning id`;
      await log(tx, row.id as string, "added", `Imported into folder ${r.folder} (${folderName(r.folder)})`, by);
      added++;
    }
    return { added, skipped };
  });
}

type Res = { ok: true } | { ok: false; error: string };

export async function moveTitle(id: string, folder: number, by: string): Promise<Res> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [t] = await tx`select folder, checked_out_to from bhph_titles where id = ${id} for update`;
    if (!t) return { ok: false as const, error: "That title isn't there anymore." };
    if (t.checked_out_to) return { ok: false as const, error: "This title is checked out. Check it in first." };
    if (Number(t.folder) === folder) return { ok: true as const };
    await tx`update bhph_titles set folder = ${folder} where id = ${id}`;
    await log(tx, id, "moved", `Folder ${t.folder} (${folderName(Number(t.folder))}) to folder ${folder} (${folderName(folder)})`, by);
    return { ok: true as const };
  });
}

export async function checkOutTitle(id: string, to: string, reason: string, by: string): Promise<Res> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [t] = await tx`select checked_out_to, released_on from bhph_titles where id = ${id} for update`;
    if (!t) return { ok: false as const, error: "That title isn't there anymore." };
    if (t.released_on) return { ok: false as const, error: "This title was already released." };
    if (t.checked_out_to) return { ok: false as const, error: `Already checked out to ${t.checked_out_to}.` };
    await tx`update bhph_titles set checked_out_to = ${to}, checked_out_at = now(), checked_out_reason = ${reason} where id = ${id}`;
    await log(tx, id, "checked_out", `To ${to}: ${reason}`, by);
    return { ok: true as const };
  });
}

export async function checkInTitle(id: string, folder: number, by: string): Promise<Res> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [t] = await tx`select checked_out_to from bhph_titles where id = ${id} for update`;
    if (!t) return { ok: false as const, error: "That title isn't there anymore." };
    if (!t.checked_out_to) return { ok: false as const, error: "This title is already in the box." };
    await tx`update bhph_titles set checked_out_to = null, checked_out_at = null, checked_out_reason = null, folder = ${folder} where id = ${id}`;
    await log(tx, id, "checked_in", `Back from ${t.checked_out_to} into folder ${folder} (${folderName(folder)})`, by);
    return { ok: true as const };
  });
}

export async function releaseTitle(id: string, to: string, on: string, by: string): Promise<Res> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [t] = await tx`select checked_out_to, released_on from bhph_titles where id = ${id} for update`;
    if (!t) return { ok: false as const, error: "That title isn't there anymore." };
    if (t.released_on) return { ok: false as const, error: "This title was already released." };
    await tx`update bhph_titles set released_on = ${on}, released_to = ${to}, checked_out_to = null, checked_out_at = null, checked_out_reason = null where id = ${id}`;
    await log(tx, id, "released", `Released to ${to} on ${on}`, by);
    return { ok: true as const };
  });
}

export async function editTitle(id: string, f: { note: string | null; brand: string | null; ownerOnTitle: string | null; lienholder: string | null; state: string | null; stockNumber: string | null }, by: string): Promise<Res> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [t] = await tx`select id from bhph_titles where id = ${id} for update`;
    if (!t) return { ok: false as const, error: "That title isn't there anymore." };
    await tx`update bhph_titles set note = ${f.note}, brand = ${f.brand}, owner_on_title = ${f.ownerOnTitle}, lienholder = ${f.lienholder}, state = ${f.state}, stock_number = ${f.stockNumber} where id = ${id}`;
    await log(tx, id, "edited", "Details changed", by);
    return { ok: true as const };
  });
}

/** When a loan is added, its title goes to folder 8 (In-house finance), if exactly one filed title matches the car. */
export async function moveTitleForNewLoan(tx: Sql | TransactionSql, loan: { vin: string | null; vinEnding: string | null }, by: string): Promise<void> {
  const rows = loan.vin
    ? await tx`select id, folder, checked_out_to from bhph_titles where vin = ${loan.vin} and released_on is null`
    : loan.vinEnding ? await tx`select id, folder, checked_out_to from bhph_titles where vin_ending = ${loan.vinEnding} and released_on is null` : [];
  if (rows.length !== 1) return;
  const t = rows[0];
  if (t.checked_out_to || Number(t.folder) === 8) return;
  await tx`update bhph_titles set folder = 8 where id = ${t.id as string}`;
  await log(tx, t.id as string, "moved", `Folder ${t.folder} to folder 8 (In-house finance) because a loan was added`, by);
}

export function summarizeTitles(titles: Title[]) {
  const filed = titles.filter((t) => !t.releasedOn);
  return {
    filed: filed.length,
    out: filed.filter((t) => t.checkedOutTo),
    outTooLong: filed.filter((t) => t.checkedOutTo && (t.outDays ?? 0) > OUT_TOO_LONG_DAYS),
  };
}
