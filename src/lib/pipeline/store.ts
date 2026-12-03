// Saving and reading the Customer Board (the customer pipeline) (tables `pipeline` and `pipeline_events`).
// Customers come in by themselves from the day the pipeline was turned on (the "pipeline_started_at" setting); older customers
// stay out unless someone adds them by hand.
import { readyDb } from "@/lib/db";
import { AI_NAME, checkReason, stageOf, SYSTEM_NAME, type PipelineCard, type PipelineEvent, type StageId } from "./rules";

type Sql = NonNullable<Awaited<ReturnType<typeof readyDb>>>;
const ms = (v: unknown) => (v ? new Date(v as string).getTime() : null);
const AUTO = SYSTEM_NAME;

const toCard = (r: Record<string, unknown>): PipelineCard => ({
  key: String(r.customer_key), name: String(r.name || "") || "Customer", phone: (r.phone as string) ?? null, email: (r.email as string) ?? null,
  vehicle: (r.vehicle as string) ?? null, source: (r.source as string) ?? null, nextVisit: ms(r.next_visit), link: (r.link as string) ?? null, repId: r.rep_id === null || r.rep_id === undefined ? null : Number(r.rep_id),
  stage: stageOf(r.stage), reason: (r.reason as string) ?? null, deadReason: (r.dead_reason as string) ?? null,
  enteredAt: ms(r.entered_at) ?? 0, stageAt: ms(r.stage_at) ?? 0, lastFollowedAt: ms(r.last_followed_at), lastFollowedBy: (r.last_followed_by as string) ?? null,
  followUps: Number(r.follow_ups ?? 0), movedBy: (r.moved_by as string) ?? null,
});
const toEvent = (r: Record<string, unknown>): PipelineEvent => ({
  id: Number(r.id), key: String(r.customer_key), name: String(r.name || "") || "Customer", kind: r.kind as PipelineEvent["kind"],
  fromStage: r.from_stage ? stageOf(r.from_stage) : null, toStage: r.to_stage ? stageOf(r.to_stage) : null,
  reason: (r.reason as string) ?? null, by: (r.by_name as string) ?? null, at: ms(r.at) ?? 0,
});

/** When the pipeline was turned on (set the first time it runs). */
async function startedAt(sql: Sql): Promise<Date> {
  const [row] = await sql`insert into app_settings (key, value) values ('pipeline_started_at', ${new Date().toISOString()})
    on conflict (key) do update set key = app_settings.key returning value`;
  return new Date(String(row.value));
}

/** Brings the pipeline up to date. Cheap (three small statements, nothing sent back), so it runs on the 5-minute timer and
 *  whenever the Pipeline page opens:
 *   - new customers since the pipeline was turned on go into New,
 *   - a customer whose sale was recorded in AutoDash moves to Purchased,
 *   - a customer who asked the AI for a person moves to Urgent follow-up (done by the AI, so it says "AI"). */
export async function syncPipeline(): Promise<{ added: number; purchased: number; urgent: number }> {
  const sql = await readyDb();
  if (!sql) return { added: 0, purchased: 0, urgent: 0 };
  const since = await startedAt(sql);
  const added = await sql`
    with fresh as (
      insert into pipeline (customer_key, stage, reason, entered_at, stage_at, moved_by)
      select c.key, 'follow_up', case when c.first_provider is not null then 'New lead from ' || c.first_provider else 'Reached out' end, coalesce(c.first_seen, now()), coalesce(c.first_seen, now()), ${AUTO}
      from customers c
      where c.first_seen >= ${since} and c.co_buyer_of is null and not exists (select 1 from pipeline p where p.customer_key = c.key)
      on conflict (customer_key) do nothing
      returning customer_key, reason, entered_at
    )
    insert into pipeline_events (customer_key, kind, to_stage, reason, by_name, at) select customer_key, 'added', 'follow_up', reason, ${AUTO}, entered_at from fresh
    returning id`;
  // Leads with no phone or email (CarsForSale's "history report pulled" leads give only a name and a "Reply to" link):
  // on the board too, under their own key, so nobody forgets them.
  const leadOnly = await sql`
    with fresh as (
      insert into pipeline (customer_key, stage, reason, entered_at, stage_at, moved_by)
      select 'l-' || l.message_id, 'follow_up', 'New lead from ' || coalesce(l.provider, 'a website') || ' (no phone or email)',
        l.received_at, l.received_at, ${AUTO}
      from leads l
      where l.received_at >= ${since} and l.customer_key is null and not l.ignored and l.kind = 'inquiry'
        and (l.name is not null or l.vehicle is not null) and not exists (select 1 from pipeline p where p.customer_key = 'l-' || l.message_id)
      on conflict (customer_key) do nothing
      returning customer_key, reason, entered_at
    )
    insert into pipeline_events (customer_key, kind, to_stage, reason, by_name, at) select customer_key, 'added', 'follow_up', reason, ${AUTO}, entered_at from fresh
    returning id`;
  const purchased = await sql`
    with moved as (
      update pipeline p set stage = 'purchased', reason = 'Sale recorded in AutoDash', stage_at = c.purchased_at, moved_by = ${AUTO}, updated_at = now()
      from customers c, (select p2.customer_key, p2.stage as old_stage from pipeline p2) old
      where c.key = p.customer_key and old.customer_key = p.customer_key and c.purchased_at is not null and c.purchased_at > p.stage_at and p.stage not in ('purchased')
      returning p.customer_key, old.old_stage, c.purchased_at
    )
    insert into pipeline_events (customer_key, kind, from_stage, to_stage, reason, by_name, at)
    select customer_key, 'moved', old_stage, 'purchased', 'Sale recorded in AutoDash', ${AUTO}, purchased_at from moved
    returning id`;
  const urgent = await sql`
    with moved as (
      update pipeline p set stage = 'urgent', reason = 'Asked for a person', stage_at = c.rep_requested_at, moved_by = ${AI_NAME}, updated_at = now()
      from customers c, (select p2.customer_key, p2.stage as old_stage from pipeline p2) old
      where c.key = p.customer_key and old.customer_key = p.customer_key and c.rep_requested_at is not null
        and c.rep_requested_at > greatest(p.stage_at, coalesce(p.last_followed_at, p.stage_at)) and p.stage in ('new', 'interested', 'follow_up')
      returning p.customer_key, old.old_stage, c.rep_requested_at
    )
    insert into pipeline_events (customer_key, kind, from_stage, to_stage, reason, by_name, at)
    select customer_key, 'moved', old_stage, 'urgent', 'Asked for a person', ${AI_NAME}, rep_requested_at from moved
    returning id`;
  return { added: added.length + leadOnly.length, purchased: purchased.length, urgent: urgent.length };
}

const CARD_SELECT = (sql: Sql) => sql`
  select p.customer_key, p.stage, p.reason, p.dead_reason, p.entered_at, p.stage_at, p.last_followed_at, p.last_followed_by, p.follow_ups, p.moved_by,
    coalesce(c.name, ld.name) as name, coalesce(c.phone, ld.phone) as phone, coalesce(c.email, ld.email) as email,
    coalesce(c.purchased_vehicle, c.last_vehicle, ld.vehicle) as vehicle, coalesce(c.first_provider, c.last_provider, ld.provider) as source, c.rep_id, ld.view_url as link,
    (select min(a.starts_at) from appointments a where a.customer_key = p.customer_key and a.status = 'scheduled' and a.starts_at > now() - interval '3 hours') as next_visit
  from pipeline p left join customers c on c.key = p.customer_key
    left join leads ld on p.customer_key like 'l-%' and ld.message_id = substr(p.customer_key, 3)`;

/** Every card: everyone still being worked, and Purchased / Dead deals from the last 120 days. */
export async function listPipeline(): Promise<PipelineCard[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`${CARD_SELECT(sql)}
    where p.stage not in ('purchased', 'dead') or p.stage_at > now() - interval '120 days'
    order by p.stage_at desc limit 3000`;
  return rows.map(toCard);
}

/** What happened, newest first (for the Dashboard view and accountability). */
export async function listEvents(since: number, limit = 800): Promise<PipelineEvent[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select e.*, coalesce(c.name, ld.name) as name from pipeline_events e left join customers c on c.key = e.customer_key
    left join leads ld on e.customer_key like 'l-%' and ld.message_id = substr(e.customer_key, 3)
    where e.at >= ${new Date(since)} order by e.at desc limit ${limit}`;
  return rows.map(toEvent);
}

/** One customer's whole story in the pipeline, oldest first. */
export async function cardHistory(key: string): Promise<PipelineEvent[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select e.*, coalesce(c.name, ld.name) as name from pipeline_events e left join customers c on c.key = e.customer_key
    left join leads ld on e.customer_key like 'l-%' and ld.message_id = substr(e.customer_key, 3)
    where e.customer_key = ${key} order by e.at, e.id limit 300`;
  return rows.map(toEvent);
}

async function cardOf(sql: Sql, key: string): Promise<PipelineCard | null> {
  const [row] = await sql`${CARD_SELECT(sql)} where p.customer_key = ${key}`;
  return row ? toCard(row) : null;
}

/** Moves a customer to another column, with the reason. */
export async function moveCard(key: string, to: StageId, reason: string, by: string): Promise<PipelineCard | null> {
  const checked = checkReason(to, reason);
  if (!checked.ok) throw new Error(checked.error);
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const [cur] = await sql`select stage from pipeline where customer_key = ${key}`;
  if (!cur) return null;
  if (cur.stage === to) {
    await sql`insert into pipeline_events (customer_key, kind, to_stage, reason, by_name) values (${key}, 'note', ${to}, ${checked.reason}, ${by})`;
  } else {
    await sql.begin(async (tx) => {
      await tx`update pipeline set stage = ${to}, reason = ${checked.reason}, dead_reason = ${to === "dead" ? checked.reason : null},
        stage_at = now(), moved_by = ${by}, updated_at = now() where customer_key = ${key}`;
      await tx`insert into pipeline_events (customer_key, kind, from_stage, to_stage, reason, by_name) values (${key}, 'moved', ${cur.stage as string}, ${to}, ${checked.reason}, ${by})`;
    });
  }
  return cardOf(sql, key);
}

/** "Followed up": records who reached out and what happened, then (optionally) moves the card. */
export async function followedUp(key: string, note: string, by: string, move?: { to: StageId; reason: string }): Promise<PipelineCard | null> {
  const n = String(note ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (n.length < 3) throw new Error("Say what happened (pick one or type it).");
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const [cur] = await sql`select stage from pipeline where customer_key = ${key}`;
  if (!cur) return null;
  await sql.begin(async (tx) => {
    await tx`insert into pipeline_events (customer_key, kind, to_stage, reason, by_name) values (${key}, 'followed_up', ${cur.stage as string}, ${n}, ${by})`;
    await tx`update pipeline set last_followed_at = now(), last_followed_by = ${by}, follow_ups = follow_ups + 1, updated_at = now() where customer_key = ${key}`;
    await tx`update customers set contacted_at = now(), updated_at = now() where key = ${key}`;
  });
  if (move && move.to !== cur.stage) return moveCard(key, move.to, move.reason || n, by);
  return cardOf(sql, key);
}

/** Someone who walked in or called (or an older customer): puts them in the pipeline by hand. */
export async function addCard(input: { name: string; phone: string; vehicle: string | null; repId: number | null; stage: StageId; reason: string }, by: string): Promise<PipelineCard> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const ten = input.phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const key = `p-${ten}`;
  await sql`insert into customers (key, name, phone, last_vehicle, rep_id, first_seen, last_seen, search)
    values (${key}, ${input.name}, ${ten}, ${input.vehicle}, ${input.repId}, now(), now(), ${[input.name, ten, input.vehicle].filter(Boolean).join(" ").toLowerCase()})
    on conflict (key) do update set name = coalesce(nullif(customers.name, ''), excluded.name), last_vehicle = coalesce(excluded.last_vehicle, customers.last_vehicle),
      rep_id = coalesce(excluded.rep_id, customers.rep_id), updated_at = now()`;
  const [exists] = await sql`select stage from pipeline where customer_key = ${key}`;
  if (exists) {
    const moved = await moveCard(key, input.stage, input.reason, by);
    if (moved) return moved;
  } else {
    await sql.begin(async (tx) => {
      await tx`insert into pipeline (customer_key, stage, reason, dead_reason, moved_by, added_by) values (${key}, ${input.stage}, ${input.reason}, ${input.stage === "dead" ? input.reason : null}, ${by}, ${by})`;
      await tx`insert into pipeline_events (customer_key, kind, to_stage, reason, by_name) values (${key}, 'added', ${input.stage}, ${input.reason}, ${by})`;
    });
  }
  return (await cardOf(sql, key))!;
}

/** Puts an existing customer (from before the pipeline started) into it. */
export async function addExisting(key: string, stage: StageId, reason: string, by: string): Promise<PipelineCard | null> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  const [c] = await sql`select key from customers where key = ${key}`;
  if (!c) return null;
  const [exists] = await sql`select 1 from pipeline where customer_key = ${key}`;
  if (exists) return moveCard(key, stage, reason, by);
  await sql.begin(async (tx) => {
    await tx`insert into pipeline (customer_key, stage, reason, dead_reason, moved_by, added_by) values (${key}, ${stage}, ${reason}, ${stage === "dead" ? reason : null}, ${by}, ${by})`;
    await tx`insert into pipeline_events (customer_key, kind, to_stage, reason, by_name) values (${key}, 'added', ${stage}, ${reason}, ${by})`;
  });
  return cardOf(sql, key);
}

export async function setCardRep(key: string, repId: number | null): Promise<PipelineCard | null> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  await sql`update customers set rep_id = ${repId}, updated_at = now() where key = ${key}`;
  return cardOf(sql, key);
}

/** Takes a customer off the board (a mistake, a duplicate). Their texts, emails and customer page stay. */
export async function removeCard(key: string): Promise<void> {
  const sql = await readyDb();
  if (!sql) throw new Error("no database");
  await sql.begin(async (tx) => {
    await tx`delete from pipeline where customer_key = ${key}`;
    await tx`delete from pipeline_events where customer_key = ${key}`;
  });
}

/** For the red number next to "Customer Board" in the menu: customers waiting on someone (Follow up, Urgent). */
export async function pipelineCounts(): Promise<{ urgent: number; followUp: number }> {
  const sql = await readyDb();
  if (!sql) return { urgent: 0, followUp: 0 };
  const [r] = await sql`select count(*) filter (where stage = 'urgent')::int as u, count(*) filter (where stage in ('follow_up', 'new', 'interested'))::int as f from pipeline`;
  return { urgent: Number(r.u), followUp: Number(r.f) };
}

/** For the Dashboard: who to reach out to first (urgent, then follow up; waiting longest first). */
export async function topToReach(limit = 5): Promise<PipelineCard[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`${CARD_SELECT(sql)} where p.stage in ('urgent', 'follow_up')
    order by case p.stage when 'urgent' then 0 else 1 end, greatest(p.stage_at, coalesce(p.last_followed_at, p.stage_at)) limit ${limit}`;
  return rows.map(toCard);
}

/** For the rest of AutoDash (the AI, appointments): moves a customer by itself, with the reason and who did it.
 *  `add` puts someone who isn't on the board yet onto it (a booked visit is worth tracking even for an older customer).
 *  Never throws: the board must not break a text, an email or a booking. */
export async function autoMove(key: string | null | undefined, to: StageId, reason: string, by: string, opts: { add?: boolean; skip?: StageId[] } = {}): Promise<void> {
  if (!key) return;
  try {
    const sql = await readyDb();
    if (!sql) return;
    const r = String(reason).replace(/\s+/g, " ").trim().slice(0, 300);
    const [cur] = await sql`select stage from pipeline where customer_key = ${key}`;
    if (!cur) {
      if (!opts.add) return;
      const [c] = await sql`select 1 from customers where key = ${key}`;
      if (!c) return;
      await sql.begin(async (tx) => {
        await tx`insert into pipeline (customer_key, stage, reason, dead_reason, moved_by, added_by) values (${key}, ${to}, ${r}, ${to === "dead" ? r : null}, ${by}, ${by}) on conflict do nothing`;
        await tx`insert into pipeline_events (customer_key, kind, to_stage, reason, by_name) values (${key}, 'added', ${to}, ${r}, ${by})`;
      });
      return;
    }
    if ((opts.skip ?? []).includes(stageOf(cur.stage))) return;
    if (cur.stage === to) {
      await sql`insert into pipeline_events (customer_key, kind, to_stage, reason, by_name) values (${key}, 'note', ${to}, ${r}, ${by})`;
      return;
    }
    await sql.begin(async (tx) => {
      await tx`update pipeline set stage = ${to}, reason = ${r}, dead_reason = ${to === "dead" ? r : null}, stage_at = now(), moved_by = ${by}, updated_at = now() where customer_key = ${key}`;
      await tx`insert into pipeline_events (customer_key, kind, from_stage, to_stage, reason, by_name) values (${key}, 'moved', ${cur.stage as string}, ${to}, ${r}, ${by})`;
    });
  } catch { /* the board is a record; never block the real work */ }
}

/** For the rest of AutoDash: writes a line on a customer's board history (a follow-up the AI sent, a note), if they're on it. */
export async function autoNote(key: string | null | undefined, kind: "followed_up" | "note", reason: string, by: string): Promise<void> {
  if (!key) return;
  try {
    const sql = await readyDb();
    if (!sql) return;
    const r = String(reason).replace(/\s+/g, " ").trim().slice(0, 300);
    const [cur] = await sql`select stage from pipeline where customer_key = ${key}`;
    if (!cur) return;
    await sql`insert into pipeline_events (customer_key, kind, to_stage, reason, by_name) values (${key}, ${kind}, ${cur.stage as string}, ${r}, ${by})`;
    if (kind === "followed_up") await sql`update pipeline set last_followed_at = now(), last_followed_by = ${by}, follow_ups = follow_ups + 1, updated_at = now() where customer_key = ${key}`;
  } catch { /* never block the real work */ }
}
