// Analytics numbers, counted inside the database (a handful of small grouped queries, no matter how many leads).
import { readyDb } from "@/lib/db";
import { cached } from "@/lib/utils/cache";

export type AnalyticsData = {
  leadsByDay: Map<string, number>;
  emailsByProvider: Map<string, number>;
  people: { source: string; scope: string | null; state: string | null; hasApp: boolean; financing: string | null; status: string; repId: number | null; n: number }[];
  appointments: { repId: number | null; status: string; n: number }[];
  /** Customers marked purchased in the range (by the day they were marked), by source and salesperson. */
  purchases: { source: string; repId: number | null; n: number }[];
};

/** Worked out at most once every 45 seconds per date range. */
export function analytics(since: Date, timeZone: string): Promise<AnalyticsData | null> {
  return cached(`analytics:${since.toISOString()}:${timeZone}`, 45_000, () => computeAnalytics(since, timeZone));
}

async function computeAnalytics(since: Date, timeZone: string): Promise<AnalyticsData | null> {
  const sql = await readyDb();
  if (!sql) return null;
  const [days, providers, people, appts, purchases] = await Promise.all([
    sql`select to_char(received_at at time zone ${timeZone}, 'YYYY-MM-DD') as d, count(*)::int as n
        from leads where not ignored and received_at >= ${since} group by 1`,
    sql`select provider, count(*)::int as n from leads where not ignored and received_at >= ${since} group by 1`,
    // People who sent a lead in the range, grouped by everything the charts need.
    sql`select coalesce(c.heard_from, c.first_provider, 'Not known') as source, coalesce(c.state_scope, c.auto_scope) as scope,
          c.state_code as state, (c.last_app_at >= ${since}) as has_app,
          coalesce(c.financing, case when c.app_count > 0 then 'needs_review' end) as financing, c.status, c.rep_id, count(*)::int as n
        from customers c
        where c.key in (select distinct customer_key from leads where not ignored and received_at >= ${since} and customer_key is not null)
        group by 1, 2, 3, 4, 5, 6, 7`,
    sql`select rep_id, status, count(*)::int as n from appointments where starts_at >= ${since} and starts_at <= now() group by 1, 2`,
    sql`select coalesce(heard_from, first_provider, 'Not known') as source, rep_id, count(*)::int as n
        from customers where status = 'purchased' and co_buyer_of is null and coalesce(purchased_at, updated_at) >= ${since} group by 1, 2`,
  ]);
  return {
    leadsByDay: new Map(days.map((r) => [r.d as string, r.n as number])),
    emailsByProvider: new Map(providers.map((r) => [(r.provider as string) ?? "Email", r.n as number])),
    people: people.map((r) => ({ source: r.source, scope: r.scope, state: r.state, hasApp: Boolean(r.has_app), financing: r.financing, status: r.status, repId: r.rep_id, n: r.n })),
    appointments: appts.map((r) => ({ repId: r.rep_id, status: r.status, n: r.n })),
    purchases: purchases.map((r) => ({ source: r.source, repId: r.rep_id, n: r.n })),
  };
}

/** For "Keep or drop?": per lead source, the people who sent a lead in the range and how far they got. */
export function sourceNumbers(since: Date): Promise<import("./source-verdict").SourceNumbers[]> {
  return cached(`sources:${since.toISOString()}`, 60_000, async () => {
    const sql = await readyDb();
    if (!sql) return [];
    const rows = await sql`
      select coalesce(c.heard_from, c.first_provider, 'Not known') as source,
        count(*)::int as people,
        count(*) filter (where coalesce(c.phone, '') <> '' or coalesce(c.email, '') <> '')::int as reachable,
        count(*) filter (where exists (select 1 from sms_messages m where m.customer_key = c.key and m.direction = 'in')
                            or exists (select 1 from ai_replies r where r.customer_key = c.key and r.kind = 'reply'))::int as answered,
        count(*) filter (where exists (select 1 from appointments a where a.customer_key = c.key and a.status not in ('canceled', 'cancelled')))::int as visits,
        count(*) filter (where c.status = 'purchased')::int as sold
      from customers c
      where c.co_buyer_of is null
        and c.key in (select distinct customer_key from leads where not ignored and received_at >= ${since} and customer_key is not null)
      group by 1`;
    return rows.map((r) => ({ source: r.source as string, people: r.people as number, reachable: r.reachable as number, answered: r.answered as number, visits: r.visits as number, sold: r.sold as number }));
  });
}

/** What each lead source costs a month, typed in on Analytics → Keep or drop? */
export async function getSourceCosts(): Promise<Record<string, number>> {
  const { getSetting } = await import("@/lib/db/data");
  try {
    const raw = JSON.parse((await getSetting("source_costs")) ?? "{}");
    return Object.fromEntries(Object.entries(raw).filter(([k, v]) => k && Number(v) > 0).map(([k, v]) => [k.slice(0, 80), Math.round(Number(v))]));
  } catch { return {}; }
}
