// "AI replies waiting for you": how many PEOPLE have an AI reply held for a person to check and send.
// Counts each person once (not each draft), and leaves out drafts nobody can or should send any more: a company line,
// a number that said STOP, a customer marked Lost, or a customer a staff member already texted after the draft was written.
import { readyDb } from "@/lib/db";

export { distinctPeople, type Draft } from "./waiting-core";
import { distinctPeople, type Draft } from "./waiting-core";

export async function waitingPeople(): Promise<{ people: number; texts: number; emails: number }> {
  const sql = await readyDb();
  if (!sql) return { people: 0, texts: 0, emails: 0 };
  const [texts, emails] = await Promise.all([
    sql`select d.phone, coalesce(d.customer_key, d.phone) as who from sms_messages d left join customers c on c.key = d.customer_key
        where d.status = 'draft' and (c.status is null or c.status <> 'lost')
          and not exists (select 1 from sms_optouts o where o.phone = d.phone)
          and not exists (select 1 from sms_messages s where s.phone = d.phone and s.direction = 'out' and not s.ai and s.status in ('sent', 'delivered', 'queued')
                          and coalesce(s.sent_at, s.created_at) > d.created_at)`,
    sql`select d.customer_key, d.to_email, coalesce(d.customer_key, d.to_email) as who from ai_replies d left join customers c on c.key = d.customer_key
        where d.status = 'draft' and (c.status is null or c.status <> 'lost')
          and not exists (select 1 from sms_messages s where s.customer_key = d.customer_key and s.direction = 'out' and not s.ai and s.status in ('sent', 'delivered', 'queued')
                          and coalesce(s.sent_at, s.created_at) > d.created_at)`,
  ]);
  const t = texts.map((r) => ({ who: String(r.who), phone: (r.phone as string) ?? null }));
  const e = emails.map((r) => ({ who: String(r.who), phone: null }));
  return { people: distinctPeople([...t, ...e]), texts: distinctPeople(t), emails: distinctPeople(e) };
}
