// "What's happening today": the first page after signing in. Everything the AI did since 6 PM yesterday (Dallas time),
// grouped by customer, and the appointments coming up.
import { readyDb } from "@/lib/db";
import { appointmentsBetween, type Appointment } from "@/lib/db/data";
import { dealership } from "@/lib/dealership";
import { addDays, dayKey, zonedToUtc } from "@/lib/utils/time";

export type TodayText = { at: number; direction: "in" | "out"; ai: boolean; body: string; status: string };
export type TodayEmail = { at: number; subject: string; customerMessage: string; body: string; status: "sent" | "draft"; kind: "lead" | "reply" };
export type TodayConversation = {
  key: string | null; name: string; phone: string | null; vehicle: string | null; repName: string | null;
  lastAt: number; aiTexts: number; theirTexts: number; aiEmails: number;
  /** AI replies held for a person (drafts), with the reason when one was saved. */ waiting: number; heldReason: string | null;
  /** The last thing said, for the one-line preview. */ preview: { who: "ai" | "them" | "team"; body: string } | null;
  emails: TodayEmail[];
};
export type TodayData = {
  since: number; todayKey: string;
  conversations: TodayConversation[];
  totals: { aiTexts: number; aiEmails: number; waiting: number; people: number };
  appointments: Appointment[];
};

/** 6 PM yesterday, Dallas time. */
export function sinceSixYesterday(now = Date.now(), timeZone = dealership.timeZone): Date {
  return zonedToUtc(addDays(dayKey(now, timeZone), -1), "18:00", timeZone) ?? new Date(now - 18 * 3600_000);
}

export async function todayData(now = Date.now()): Promise<TodayData | null> {
  const sql = await readyDb();
  if (!sql) return null;
  const tz = dealership.timeZone;
  const since = sinceSixYesterday(now, tz);
  const todayKey = dayKey(now, tz);
  const startToday = zonedToUtc(todayKey, "00:00", tz) ?? new Date(now);
  const weekOut = zonedToUtc(addDays(todayKey, 8), "00:00", tz) ?? new Date(now + 8 * 86400_000);

  const [texts, emails, appts] = await Promise.all([
    sql`select customer_key, phone, direction, ai, status, body, error, coalesce(sent_at, created_at) as at
        from sms_messages where coalesce(sent_at, created_at) >= ${since} and status <> 'discarded'
        order by coalesce(sent_at, created_at) limit 1500`,
    sql`select customer_key, customer_name, to_email, vehicle, subject, customer_message, body, status, error, kind, coalesce(sent_at, created_at) as at
        from ai_replies where coalesce(sent_at, created_at) >= ${since} and status in ('sent', 'draft')
        order by coalesce(sent_at, created_at) limit 400`,
    appointmentsBetween(startToday, weekOut),
  ]);

  const map = new Map<string, TodayConversation & { touchedByAi: boolean }>();
  const get = (key: string | null, phoneOrEmail: string, at: number) => {
    const id = key ?? phoneOrEmail;
    let c = map.get(id);
    if (!c) {
      c = { key, name: "", phone: null, vehicle: null, repName: null, lastAt: at, aiTexts: 0, theirTexts: 0, aiEmails: 0, waiting: 0, heldReason: null, preview: null, emails: [], touchedByAi: false };
      map.set(id, c);
    }
    c.lastAt = Math.max(c.lastAt, at);
    return c;
  };
  for (const m of texts) {
    const at = new Date(m.at as string).getTime();
    const c = get((m.customer_key as string) ?? null, String(m.phone ?? ""), at);
    c.phone ??= (m.phone as string) ?? null;
    const body = String(m.body ?? "");
    if (m.direction === "in") { c.theirTexts++; c.preview = { who: "them", body }; continue; }
    if (m.ai) c.touchedByAi = true;
    if (m.status === "draft") {
      if (m.ai) { c.waiting++; const e = String(m.error ?? ""); if (e.startsWith("held: ")) c.heldReason = e.slice(6); }
      continue;
    }
    if (m.ai) c.aiTexts++;
    c.preview = { who: m.ai ? "ai" : "team", body };
  }
  for (const r of emails) {
    const at = new Date(r.at as string).getTime();
    const c = get((r.customer_key as string) ?? null, String(r.to_email ?? ""), at);
    c.touchedByAi = true;
    if (!c.name && r.customer_name) c.name = r.customer_name as string;
    c.vehicle ??= (r.vehicle as string) ?? null;
    if (r.status === "draft") {
      c.waiting++;
      const e = String(r.error ?? "");
      if (e.startsWith("Waiting for a person to check: ")) c.heldReason = e.slice(31);
    } else c.aiEmails++;
    c.emails.push({ at, subject: String(r.subject ?? ""), customerMessage: String(r.customer_message ?? ""), body: String(r.body ?? ""), status: r.status === "draft" ? "draft" : "sent", kind: r.kind === "reply" ? "reply" : "lead" });
    if (!c.preview || c.lastAt === at) c.preview = { who: "ai", body: String(r.body ?? "").split(/\n\s*\n/).find((p) => !/^(hi|hello|hey)\b[^.!?]{0,30}[,!]?$/i.test(p.trim()))?.trim() ?? String(r.body ?? "") };
  }

  const list = [...map.values()].filter((c) => c.touchedByAi);
  const keys = [...new Set(list.map((c) => c.key).filter(Boolean))] as string[];
  if (keys.length) {
    const people = await sql`select c.key, c.name, c.phone, c.last_vehicle, r.name as rep_name from customers c left join reps r on r.id = c.rep_id where c.key = any(${keys})`;
    const byKey = new Map(people.map((p) => [p.key as string, p]));
    for (const c of list) {
      const p = c.key ? byKey.get(c.key) : undefined;
      if (!p) continue;
      c.name = (p.name as string) || c.name;
      c.phone = c.phone ?? ((p.phone as string) ?? null);
      c.vehicle = c.vehicle ?? ((p.last_vehicle as string) ?? null);
      c.repName = (p.rep_name as string) ?? null;
    }
  }
  const conversations = list
    .map(({ touchedByAi: _t, ...c }) => ({ ...c, name: c.name || "Customer", emails: c.emails.sort((a, b) => a.at - b.at) }))
    .sort((a, b) => Number(b.waiting > 0) - Number(a.waiting > 0) || b.lastAt - a.lastAt);

  return {
    since: since.getTime(), todayKey, conversations,
    totals: {
      aiTexts: conversations.reduce((n, c) => n + c.aiTexts, 0),
      aiEmails: conversations.reduce((n, c) => n + c.aiEmails, 0),
      waiting: conversations.reduce((n, c) => n + c.waiting, 0),
      people: conversations.length,
    },
    appointments: appts.filter((a) => a.status !== "canceled" && a.startsAt.getTime() >= now - 60 * 60_000),
  };
}
