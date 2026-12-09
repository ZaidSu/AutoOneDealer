// One-time repair for update 130. Lead emails that gave no phone number (mostly Autotrader and Kelley Blue Book) were saved
// with the sender's own support number from the bottom of the email. All those people became one "customer" and the AI kept
// texting a company line. Each email is read again, the company number is removed, and every person gets their own record.
// Then recent Autotrader / Cars.com leads that were saved without a name or message are filled in. Runs from the lead import,
// a little at a time, and never again once finished.
import { customerKey } from "@/lib/customers";
import type { db } from "@/lib/db";
import type { Lead } from "@/lib/gmail";
import { addToCustomer, toLead } from "./store";

type Sql = NonNullable<ReturnType<typeof db>>;
type Reread = (messageId: string) => Promise<Lead | null>;

const TOLL_FREE = "^8(00|33|44|55|66|77|88)[0-9]{7}$";
const COX = ["Autotrader", "kbb.com"];

const setting = async (sql: Sql, key: string) => (await sql`select value from app_settings where key = ${key}`)[0]?.value as string | undefined;
const save = (sql: Sql, key: string, value: string) =>
  sql`insert into app_settings (key, value) values (${key}, ${value}) on conflict (key) do update set value = excluded.value, updated_at = now()`;

export async function repairCompanyNumbers(sql: Sql, reread: Reread, deadline: number): Promise<void> {
  if ((await setting(sql, "repair_v130")) === "done") return;

  // 1. The merged records are taken apart first, so nobody is filed back under the company's number. One the team has worked
  // on (a sale, a visit, notes, a salesperson, a logged call) is kept, without the number.
  if ((await setting(sql, "repair_v130_split")) === undefined) {
    await sql.begin(async (t) => {
      const tx = t as unknown as Sql;
      const merged = await tx`select distinct customer_key as key from leads where phone ~ ${TOLL_FREE} and customer_key = 'p-' || phone`;
      for (const { key } of merged as unknown as { key: string }[]) {
        await tx`update sms_messages set status = 'discarded' where phone = ${`+1${key.slice(2)}`} and status = 'draft'`;
        const [keep] = await tx`select 1 from customers c where c.key = ${key} and (c.purchased_at is not null or c.rep_id is not null or c.notes <> ''
          or exists (select 1 from appointments a where a.customer_key = c.key)
          or exists (select 1 from activities x where x.customer_key = c.key and x.staff is not null and x.staff !~* '^(AI|AutoDash)'))`;
        if (keep) { await tx`update customers set phone = null where key = ${key}`; continue; }
        await tx`delete from pipeline_events where customer_key = ${key}`;
        await tx`delete from pipeline where customer_key = ${key}`;
        await tx`delete from customer_summaries where customer_key = ${key}`;
        await tx`delete from activities where customer_key = ${key}`;
        await tx`update sms_messages set customer_key = null where customer_key = ${key}`;
        await tx`delete from customers where key = ${key}`;
      }
      await save(tx, "repair_v130_split", "done");
    });
  }

  // 2. Every lead holding a company number, oldest first.
  const bad = await sql`select * from leads where phone ~ ${TOLL_FREE} order by received_at asc limit 60`;
  for (const row of bad) {
    if (Date.now() >= deadline) return;
    const old = toLead(row);
    let fresh: Lead | null = null;
    try { fresh = await reread(old.messageId); } catch (error) {
      // A deleted email can't be read again: the company number is still removed. Anything else is tried again later.
      if (!/404|not ?found/i.test(String((error as Error)?.message))) throw error;
    }
    const reminder = /lead reminder/i.test(old.subject);
    const cox = COX.includes(old.provider);
    const lead: Lead = {
      ...old,
      name: fresh?.name ?? old.name,
      phone: fresh?.phone ?? null,
      email: fresh && cox ? fresh.email : fresh?.email ?? old.email,
      location: fresh?.location ?? old.location,
      vehicle: fresh?.vehicle ?? old.vehicle,
      vin: fresh?.vin ?? old.vin,
      comments: fresh?.comments ?? old.comments,
      viewUrl: fresh?.viewUrl ?? old.viewUrl,
    };
    await sql.begin(async (t) => {
      const tx = t as unknown as Sql;
      const key = reminder || row.ignored ? null : await addToCustomer(tx, lead);
      await tx`update leads set name = ${lead.name}, phone = ${lead.phone}, email = ${lead.email}, location = ${lead.location}, vehicle = ${lead.vehicle},
        vin = ${lead.vin}, comments = ${lead.comments}, view_url = ${lead.viewUrl}, customer_key = ${key ?? customerKey(lead)}, ignored = ${reminder || Boolean(row.ignored)}
        where message_id = ${lead.messageId}`;
      await tx`update ai_replies set customer_key = ${key} where lead_id = ${lead.messageId}`;
      if (key && lead.email) await tx`update customer_replies set customer_key = ${key} where lower(from_email) = ${lead.email.toLowerCase()}`;
    });
  }
  if (bad.length === 60) return; // more next run

  // 3. Names and messages that weren't read before (Autotrader's "Buyer Comments", Cars.com's shopper name).
  const before = new Date((await setting(sql, "repair_v130_before")) ?? Date.now() + 86400_000);
  const thin = await sql`select * from leads where not ignored and received_at < ${before} and received_at > now() - interval '30 days'
    and ((provider = any(${COX}) and (comments is null or name is null)) or (provider = 'Cars.com' and name is null) or (provider = any(${COX}) and subject ilike '%lead reminder%'))
    order by received_at desc limit 25`;
  for (const row of thin) {
    if (Date.now() >= deadline) return;
    if (/lead reminder/i.test(row.subject as string)) {
      await sql`update leads set ignored = true where message_id = ${row.message_id}`;
    } else {
      const fresh = await reread(row.message_id as string).catch(() => null);
      if (fresh) {
        await sql`update leads set name = coalesce(name, ${fresh.name}), comments = coalesce(comments, ${fresh.comments}), location = coalesce(location, ${fresh.location}),
          vin = coalesce(vin, ${fresh.vin}) where message_id = ${row.message_id}`;
        if (row.customer_key && fresh.name) {
          await sql`update customers set name = ${fresh.name}, search = left(lower(${fresh.name} || ' ' || coalesce(search, '')), 2000), updated_at = now()
            where key = ${row.customer_key} and (name is null or name = '')`;
        }
      }
    }
    await save(sql, "repair_v130_before", new Date(row.received_at as string).toISOString());
  }
  if (thin.length < 25) await save(sql, "repair_v130", "done");
}
