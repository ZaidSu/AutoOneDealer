// Saving and reading deals (table `deals`), and filling in funding from lender emails.
import { readyDb } from "@/lib/db";
import { fundingOf, positionBetween, stageOf, type Deal, type DealInput, type StageId } from "./rules";
import type { FundingEmail } from "./funding-email";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const ms = (v: unknown) => (v ? new Date(v as string).getTime() : null);
const toDeal = (r: Record<string, unknown>): Deal => ({
  id: Number(r.id), customerName: String(r.customer_name ?? ""), customerKey: (r.customer_key as string) ?? null, phone: (r.phone as string) ?? null,
  vehicle: (r.vehicle as string) ?? null, vin: (r.vin as string) ?? null, stage: stageOf(r.stage), funding: fundingOf(r.funding),
  lender: (r.lender as string) ?? null, appNumber: (r.app_number as string) ?? null, amountFinanced: num(r.amount_financed), netCheck: num(r.net_check),
  holdReason: (r.hold_reason as string) ?? null, fundedAt: ms(r.funded_at), repId: num(r.rep_id), notes: String(r.notes ?? ""),
  position: Number(r.position ?? 0), stageAt: ms(r.stage_at) ?? 0, createdBy: (r.created_by as string) ?? null,
  createdAt: ms(r.created_at) ?? 0, updatedAt: ms(r.updated_at) ?? 0, fromEmail: Boolean(r.from_email),
});
const COLS = "id, customer_name, customer_key, phone, vehicle, vin, stage, funding, lender, app_number, amount_financed, net_check, hold_reason, funded_at, rep_id, notes, position, stage_at, created_by, created_at, updated_at, from_email";

/** Open deals, plus done and dead deals from the last 120 days (older ones drop off the board, they stay saved). */
export async function listDeals(): Promise<Deal[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select ${sql.unsafe(COLS)} from deals
    where stage in ('working', 'pending') or stage_at > now() - interval '120 days' or (stage = 'done' and funding in ('waiting', 'hold'))
    order by stage, position, id limit 1500`;
  return rows.map(toDeal);
}

/** The customer this deal is for, when exactly one customer has that phone number or that name. */
async function findCustomer(sql: NonNullable<Awaited<ReturnType<typeof readyDb>>>, name: string | null | undefined, phone: string | null | undefined, vin?: string | null): Promise<string | null> {
  if (vin) {
    const [sold] = await sql`select sold_customer_key from inventory where upper(vin) = ${vin.toUpperCase()} and sold_customer_key is not null limit 1`;
    if (sold?.sold_customer_key) return sold.sold_customer_key as string;
  }
  const digits = String(phone ?? "").replace(/\D/g, "").slice(-10);
  if (digits.length === 10) {
    const rows = await sql`select key from customers where right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = ${digits} limit 2`;
    if (rows.length === 1) return rows[0].key as string;
  }
  const n = String(name ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (n.length >= 4) {
    const rows = await sql`select key from customers where lower(trim(name)) = ${n} limit 2`;
    if (rows.length === 1) return rows[0].key as string;
  }
  return null;
}

async function endOf(sql: NonNullable<Awaited<ReturnType<typeof readyDb>>>, stage: StageId, notId = 0) {
  const [last] = await sql`select max(position) as p from deals where stage = ${stage} and id <> ${notId}`;
  return positionBetween(last?.p === null || last?.p === undefined ? null : Number(last.p), null);
}

export async function createDeal(v: DealInput, by: string): Promise<Deal> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const stage = stageOf(v.stage);
  const funding = fundingOf(v.funding);
  const key = await findCustomer(sql, v.customerName, v.phone, v.vin).catch(() => null);
  const [row] = await sql`insert into deals (customer_name, customer_key, phone, vehicle, vin, stage, funding, lender, app_number, amount_financed, net_check,
      hold_reason, funded_at, rep_id, notes, position, created_by)
    values (${v.customerName!}, ${key}, ${v.phone ?? null}, ${v.vehicle ?? null}, ${v.vin ?? null}, ${stage}, ${funding}, ${v.lender ?? null}, ${v.appNumber ?? null},
      ${v.amountFinanced ?? null}, ${v.netCheck ?? null}, ${v.holdReason ?? null}, ${funding === "funded" ? new Date() : null}, ${v.repId ?? null},
      ${v.notes ?? ""}, ${await endOf(sql, stage)}, ${by})
    returning ${sql.unsafe(COLS)}`;
  return toDeal(row);
}

export async function updateDeal(id: number, v: DealInput): Promise<Deal | null> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const [cur] = await sql`select ${sql.unsafe(COLS)} from deals where id = ${id}`;
  if (!cur) return null;
  const was = toDeal(cur);
  const next = { ...was, ...v };
  const moved = next.stage !== was.stage;
  const position = moved ? await endOf(sql, next.stage, id) : was.position;
  const renamed = v.customerName !== undefined && v.customerName !== was.customerName || v.phone !== undefined && v.phone !== was.phone;
  const key = renamed || !was.customerKey ? (await findCustomer(sql, next.customerName, next.phone, next.vin).catch(() => null)) ?? was.customerKey : was.customerKey;
  const [row] = await sql`update deals set customer_name = ${next.customerName}, customer_key = ${key}, phone = ${next.phone}, vehicle = ${next.vehicle}, vin = ${next.vin},
      stage = ${next.stage}, funding = ${next.funding}, lender = ${next.lender}, app_number = ${next.appNumber}, amount_financed = ${next.amountFinanced},
      net_check = ${next.netCheck}, hold_reason = ${next.funding === "hold" ? next.holdReason : null},
      funded_at = ${next.funding === "funded" ? (was.fundedAt ? new Date(was.fundedAt) : new Date()) : null},
      rep_id = ${next.repId}, notes = ${next.notes}, position = ${position}, stage_at = ${moved ? new Date() : new Date(was.stageAt || Date.now())}, updated_at = now()
    where id = ${id} returning ${sql.unsafe(COLS)}`;
  return row ? toDeal(row) : null;
}

/** Drag and drop: put the card in `stage`, between the cards `beforeId` and `afterId` (either can be missing). */
export async function moveDeal(id: number, stage: StageId, beforeId: number | null, afterId: number | null): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const ids = [beforeId, afterId].filter((x): x is number => Number.isInteger(x));
  const near = ids.length ? await sql`select id, position from deals where id = any(${ids}) and stage = ${stage}` : [];
  const pos = (x: number | null) => { const r = near.find((n) => Number(n.id) === x); return r ? Number(r.position) : null; };
  const position = pos(beforeId) === null && pos(afterId) === null ? await endOf(sql, stage, id) : positionBetween(pos(beforeId), pos(afterId));
  const rows = await sql`update deals set position = ${position}, stage_at = case when stage = ${stage} then stage_at else now() end, stage = ${stage}, updated_at = now()
    where id = ${id} returning id`;
  return rows.length > 0;
}

export async function deleteDeal(id: number): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  return (await sql`delete from deals where id = ${id} returning id`).length > 0;
}

/** A lender's funding email: finds the deal (same lender and application number, else the same VIN on an open or done deal) and
 *  sets its funding. With no deal yet, adds one as a Done deal (the lender only emails about deals that were booked).
 *  An older email never undoes a newer one (they can arrive out of order). Returns what changed, or null if nothing did. */
export async function applyFundingEmail(f: FundingEmail, messageId: string, receivedAt: number): Promise<{ dealId: number; created: boolean } | null> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const seen = await sql`select 1 from deal_emails where message_id = ${messageId}`;
  if (seen.length) return null;
  const at = new Date(receivedAt);
  let [deal] = await sql`select id, funding, funding_email_at, stage from deals where lower(lender) = ${f.lender.toLowerCase()} and app_number = ${f.appNumber} limit 1`;
  if (!deal && f.vin) [deal] = await sql`select id, funding, funding_email_at, stage from deals where upper(vin) = ${f.vin} and stage <> 'dead' order by updated_at desc limit 1`;
  let created = false;
  if (!deal) {
    const key = await findCustomer(sql, f.customerName, null, f.vin).catch(() => null);
    const [car] = f.vin ? await sql`select title from inventory where upper(vin) = ${f.vin} limit 1` : [];
    const [cust] = key ? await sql`select phone, rep_id from customers where key = ${key}` : [];
    [deal] = await sql`insert into deals (customer_name, customer_key, phone, vehicle, vin, stage, funding, lender, app_number, rep_id, position, from_email, created_by, stage_at)
      values (${f.customerName ?? `Westlake app ${f.appNumber}`}, ${key}, ${(cust?.phone as string) ?? null}, ${(car?.title as string) ?? null}, ${f.vin},
        'done', 'waiting', ${f.lender}, ${f.appNumber}, ${(cust?.rep_id as number) ?? null}, ${await endOf(sql, "done")}, true, ${`${f.lender} email`}, ${at})
      returning id, funding, funding_email_at, stage`;
    created = true;
  }
  const newer = !deal.funding_email_at || new Date(deal.funding_email_at as string).getTime() <= receivedAt;
  if (newer) {
    await sql`update deals set
        funding = ${f.status}, hold_reason = ${f.status === "hold" ? f.holdReason : null},
        funded_at = ${f.status === "funded" ? at : null}, funding_email_at = ${at},
        lender = coalesce(lender, ${f.lender}), app_number = coalesce(app_number, ${f.appNumber}), vin = coalesce(vin, ${f.vin}),
        net_check = coalesce(${f.netCheck}, net_check), amount_financed = coalesce(${f.amountFinanced}, amount_financed),
        -- Booked with the lender means the deal is done (a dead deal stays dead: a person decided that).
        stage = case when stage in ('working', 'pending') then 'done' else stage end,
        stage_at = case when stage in ('working', 'pending') then ${at} else stage_at end,
        updated_at = now()
      where id = ${deal.id}`;
  }
  await sql`insert into deal_emails (message_id, deal_id, kind, received_at) values (${messageId}, ${deal.id}, ${f.status}, ${at}) on conflict do nothing`;
  return { dealId: Number(deal.id), created };
}

/** The message ids already read, so each funding email is opened only once. */
export async function seenFundingEmails(ids: string[]): Promise<Set<string>> {
  const sql = await readyDb();
  if (!sql || !ids.length) return new Set();
  const rows = await sql`select message_id from deal_emails where message_id = any(${ids})`;
  return new Set(rows.map((r) => r.message_id as string));
}

/** For the sidebar badge: done deals the lender hasn't funded yet. */
export async function dealCounts(): Promise<{ awaiting: number; hold: number; open: number }> {
  const sql = await readyDb();
  if (!sql) return { awaiting: 0, hold: 0, open: 0 };
  const [r] = await sql`select count(*) filter (where stage = 'done' and funding in ('waiting', 'hold'))::int as awaiting,
      count(*) filter (where stage <> 'dead' and funding = 'hold')::int as hold, count(*) filter (where stage in ('working', 'pending'))::int as open from deals`;
  return { awaiting: r.awaiting as number, hold: r.hold as number, open: r.open as number };
}
