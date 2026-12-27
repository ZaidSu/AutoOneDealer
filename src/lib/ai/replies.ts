// AI email replies to new leads: Claude writes a draft, a person approves it, AutoDash sends it from the
// dealership Gmail to the customer's own address. Every draft and every sent email is kept in ai_replies.
import { CARZING_FROM } from "@/lib/parsers/carzing";
import { DEPOSIT_RULES, riskyPromise } from "@/lib/ai/status-rules";
import { dealershipFacts } from "@/lib/ai/facts";
export { dealershipFacts };
import { guardReply } from "@/lib/ai/reply-guard";
import { askClaude, aiConfigured } from "@/lib/ai/claude";
import { getAiTraining, getDealershipInfo } from "@/lib/ai/settings";
import { canSendFrom } from "@/lib/auth/google";
import { logActivity } from "@/lib/crm/queries";
import { readyDb, trace } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/db/data";
import { aiStartDate, dataStartDate, dealership } from "@/lib/dealership";
import { aiHoursOpen, aiHoursText, aiNextOpening } from "@/lib/ai/schedule";
import { withGmail } from "@/lib/gmail";
import { loadGmailConnection } from "@/lib/gmail/connection";
import { channelOn } from "@/lib/ai/switches";
import { availabilityNote } from "@/lib/inventory";
import { EMAIL_FOOTER } from "@/lib/legal/config";
import { isOfferUp, OFFERUP_TEXT_RULES, textify } from "@/lib/ai/offerup-style";
import { actOnConversation } from "@/lib/ai/conversation-actions";

export type ReplyStatus = "draft" | "sent" | "discarded" | "skipped" | "failed";
export type AiReply = {
  id: number; leadId: string; customerKey: string | null; customerName: string | null; toEmail: string; vehicle: string | null;
  provider: string | null; customerMessage: string; subject: string; body: string; status: ReplyStatus; error: string | null;
  leadReceivedAt: number | null; createdAt: number; sentAt: number | null; sentBy: string | null;
  /** "lead": first reply to a new lead. "reply": answering a customer who wrote back. "followup": checking back after silence. */
  kind: "lead" | "reply" | "followup";
};

const toReply = (r: Record<string, unknown>): AiReply => ({
  id: Number(r.id), leadId: r.lead_id as string, customerKey: (r.customer_key as string) ?? null, customerName: (r.customer_name as string) ?? null,
  toEmail: r.to_email as string, vehicle: (r.vehicle as string) ?? null, provider: (r.provider as string) ?? null,
  customerMessage: (r.customer_message as string) ?? "", subject: r.subject as string, body: r.body as string,
  status: r.status as ReplyStatus, error: (r.error as string) ?? null,
  leadReceivedAt: r.lead_received_at ? new Date(r.lead_received_at as string).getTime() : null,
  createdAt: new Date(r.created_at as string).getTime(), sentAt: r.sent_at ? new Date(r.sent_at as string).getTime() : null,
  sentBy: (r.sent_by as string) ?? null,
  kind: (r.kind as "lead" | "reply" | "followup") ?? "lead",
});

// Addresses that can't be a customer: listing sites' no-reply senders and our own mailbox.
export const NOT_A_CUSTOMER = /^(no-?reply|do-?not-?reply|notifications?|leads?|alerts?|mailer-daemon)(\+[^@]*)?@|@(cars\.com|cargurus\.com|carsforsale\.com|edmunds\.com|autotrader\.com|carzing\.com|facebookmail\.com|truecar\.com|offerup\.com)$/i;

/** Automatic sending: off means the AI only writes drafts and a person clicks Send. Off unless someone turns it on. */
export async function getAutoSend(): Promise<boolean> {
  return (await getSetting("ai_auto_send").catch(() => null)) === "on";
}
export async function setAutoSend(on: boolean) {
  await setSetting("ai_auto_send", on ? "on" : "off");
}

/** Writes drafts for new leads that have an email address. Called by the timer and the "Check now" button. */
export async function draftNewReplies({ max = 4, force = false } = {}): Promise<{ drafted: number; sent: number; skipped: number; waiting: string | null }> {
  if (!aiConfigured()) return { drafted: 0, sent: 0, skipped: 0, waiting: "The AI key isn't set up in Vercel yet." };
  if (!force && !(await aiHoursOpen())) return { drafted: 0, sent: 0, skipped: 0, waiting: `Outside AI hours (${await aiHoursText()}). New leads get replies ${await aiNextOpening()}.` };
  if (!force && !(await channelOn("email"))) return { drafted: 0, sent: 0, skipped: 0, waiting: "AI emails are switched off (turn them on at the top of this page)." };
  const sql = await readyDb();
  if (!sql) return { drafted: 0, sent: 0, skipped: 0, waiting: "The database isn't connected." };

  // Drafts written for leads from before the AI start day are cleared out, so nobody sends them by mistake.
  await sql`update ai_replies set status = 'discarded', error = 'From before the AI start date'
    where status = 'draft' and lead_received_at < ${aiStartDate()}`;
  // Recent leads with an email that don't have a reply row yet: from the AI start day on, and at most 2 days old.
  // Oldest first, so nobody waits longest.
  const since = new Date(Math.max(aiStartDate().getTime(), Date.now() - 2 * 86400_000));
  // CarZing leads weren't read before December 8, 2026: every CarZing lead from November 1 on is answered once.
  const sinceCarZing = new Date(Math.max(aiStartDate().getTime(), CARZING_FROM.getTime()));
  const leads = await sql`
    select l.* from leads l
    where not l.ignored and l.email is not null and l.email <> '' and (l.received_at >= ${since} or (l.provider = 'CarZing' and l.received_at >= ${sinceCarZing}
        -- an older CarZing lead is skipped if someone on the team already texted them, they bought, or they have a visit booked
        and (l.customer_key is null or (not exists (select 1 from customers cu where cu.key = l.customer_key and cu.purchased_at is not null)
        and not exists (select 1 from sms_messages sm where sm.customer_key = l.customer_key and sm.direction = 'out' and not sm.ai and sm.status <> 'discarded')
        and not exists (select 1 from appointments ap where ap.customer_key = l.customer_key)))))
      and not exists (select 1 from ai_replies r where r.lead_id = l.message_id)
    order by l.received_at asc limit ${max}`;
  if (leads.length === 0) return { drafted: 0, sent: 0, skipped: 0, waiting: null };

  const [info, training, connection, autoSend] = await Promise.all([getDealershipInfo(), getAiTraining(), loadGmailConnection(undefined), getAutoSend()]);
  // Only sends by itself during AI hours (never from "Write replies now" at night) and only if Gmail may send.
  const sendNow = autoSend && canSendFrom(connection) && (await aiHoursOpen());
  let drafted = 0;
  let sent = 0;
  let skipped = 0;
  let failure: unknown = null;
  for (const lead of leads) {
    const email = String(lead.email).trim().toLowerCase();
    const base = {
      lead_id: lead.message_id, customer_key: lead.customer_key, customer_name: lead.name, to_email: email, vehicle: lead.vehicle,
      provider: lead.provider, customer_message: String(lead.comments ?? "").slice(0, 4000), lead_received_at: lead.received_at,
    };
    const skip = async (reason: string) => {
      skipped++;
      await sql`insert into ai_replies ${sql({ ...base, subject: "", body: "", status: "skipped", error: reason })} on conflict (lead_id) do nothing`;
    };
    if (NOT_A_CUSTOMER.test(email) || email === connection?.mailbox) { await skip("Not a customer's email address."); continue; }
    // Anyone who asked to unsubscribe never gets an AI email.
    const [stopped] = await sql`select 1 from customers where lower(email) = ${email} and email_optout limit 1`;
    if (stopped) { await skip("This customer asked to stop emails."); continue; }
    const [paused] = await sql`select 1 from customers where (key = ${lead.customer_key ?? ""} or lower(email) = ${email}) and ai_paused limit 1`;
    if (paused) { await skip("The AI is switched off for this customer."); continue; }
    // One AI email per customer per week, even if they send several leads.
    const [recent] = await sql`select 1 from ai_replies where to_email = ${email} and status in ('draft', 'sent') and created_at > now() - interval '7 days' limit 1`;
    if (recent) { await skip("This customer already has an AI email from the last 7 days."); continue; }
    try {
      const { subject, body, leaked } = await writeReply(lead, info, training);
      const [row] = await sql`insert into ai_replies ${sql({ ...base, subject, body, status: "draft" })} on conflict (lead_id) do nothing returning id`;
      drafted++;
      // A first message that already needs a person (asks for a Carfax, talks numbers, wants to buy) alerts the dealership phone right away.
      if (row && lead.customer_key && String(lead.comments ?? "").trim().length > 8) {
        await actOnConversation({
          customerKey: String(lead.customer_key), name: (lead.name as string) ?? null, phone: (lead.phone as string) ?? null, email, vehicle: (lead.vehicle as string) ?? null, channel: "email",
          conversation: `Customer (first message${lead.provider ? `, from ${lead.provider}` : ""}): ${String(lead.comments).slice(0, 1500)}\nDealership (reply being sent now): ${body}`,
          sentAt: lead.received_at ? new Date(lead.received_at as string).getTime() : undefined,
        });
      }
      const held = riskyPromise(body, String(lead.comments ?? "")) ?? (leaked ? "contained the AI's own notes, which were cut out" : null);
      if (held && row) await sql`update ai_replies set error = ${`Waiting for a person to check: ${held}`} where id = ${row.id}`.catch(() => undefined);
      if (row && sendNow && !held) { // a reply that promises something only a person can promise waits as a draft
        const result = await sendReply(Number(row.id), { subject, body }, "AI (automatic)");
        if (result.ok) sent++;
        else console.error("[autodash:ai] automatic send failed, left as a draft:", result.error);
      }
    } catch (error) {
      // Not saved, so it's tried again on the next check; the other leads still get theirs now.
      console.error("[autodash:ai] couldn't write a reply:", error instanceof Error ? error.message : error);
      failure = error;
    }
  }
  if (failure && drafted === 0) throw failure; // nothing worked: show why
  trace("ai", `drafted ${drafted}, sent ${sent}, skipped ${skipped}`);
  return { drafted, sent, skipped, waiting: null };
}

async function writeReply(lead: Record<string, unknown>, info: Awaited<ReturnType<typeof getDealershipInfo>>, training: Awaited<ReturnType<typeof getAiTraining>>) {
  const offerUp = isOfferUp(lead.provider, lead.email);
  const system = offerUp ? `You write quick replies for ${dealership.name}, a used car dealership, to a customer who messaged about a car on OfferUp.
${OFFERUP_TEXT_RULES}
${DEPOSIT_RULES}
- Follow the dealership's own instructions below over these defaults when they conflict, except never invent facts, never break the rules above from HOLDS to CARFAX, and never add a sign-off.
"body" holds only the words the customer reads: never notes about the customer, the conversation or your thinking.
Reply with only JSON: {"subject": "...", "body": "..."}` : `You write email replies for ${dealership.name}, a used car dealership, to customers who just sent a lead through a car listing site.
Write like a friendly, professional salesperson at the dealership. Rules:
- Plain text only. No markdown, no bullet symbols, no emojis. 60 to 130 words.
- Thank them by first name if you have it, mention the exact car they asked about, and answer their question if you can from the facts below.
- Never make up prices, financing approvals, interest rates, trade-in values, or anything not in the facts. If you don't know, say a salesperson will confirm.
- Availability: use the LIVE INVENTORY CHECK and the CARS ON OUR LOT list below. A car on the list is available; one the check says is not listed may be sold. If there is no check or list, say a salesperson will confirm it.
${DEPOSIT_RULES}
- End by inviting them to come see the car, with a clear next step (reply with a time that works, or call). When you name a visit day, write the weekday and date exactly as in the CALENDAR.
- Sign off as "The team at ${dealership.name}" with the dealership phone number if you have it.
- If the customer wrote in Spanish, reply in Spanish.
- If the lead is from OfferUp, the customer is chatting inside the OfferUp app: answer their question directly in 40 to 90 words, in a conversational tone, with no "thank you for your inquiry" opening.
- If the lead is a financing pre-qualification (for example from Westlake Financial): congratulate them on being pre-qualified for that car, invite them to come in to finish the deal and see the car, and list what to bring if it's given. You may mention the down payment and monthly payment it shows, but always as pre-qualified estimates, never as a final approval, and don't mention the APR. For availability, follow the LIVE INVENTORY CHECK; if there is none, say the team will confirm.
- Follow the dealership's own instructions below over these defaults when they conflict, except never invent facts and never break the rules above from HOLDS to CARFAX.
"body" holds only the words the customer reads: never notes about the customer, the conversation or your thinking.
Reply with only JSON: {"subject": "...", "body": "..."}`;
  const stillForSale = await availabilityNote(lead.vehicle as string | null, { vin: lead.vin as string | null, stock: lead.stock as string | null, phone: info.phone });
  const prompt = `${dealershipFacts(info, training)}

${stillForSale ? `${stillForSale}\n\n` : ""}THE LEAD
Type: ${lead.kind === "application" ? "Credit application" : `${lead.type ?? "Inquiry"}`}
From: ${lead.provider ?? "a listing site"}
Customer name: ${lead.name ?? "not given"}
Car they asked about: ${lead.vehicle ?? "not given"}
Their message: ${String(lead.comments ?? "").slice(0, 3000) || "(no message, just the inquiry)"}`;
  const text = await askClaude({ system, prompt, maxTokens: 700 });
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  let parsed: { subject?: string; body?: string } = {};
  try { parsed = JSON.parse(json); } catch { /* handled below */ }
  const guarded = guardReply(String(parsed.body ?? ""), { dealerName: offerUp ? dealership.name : undefined });
  const body = offerUp ? textify(guarded.text) : guarded.text;
  if (body.length < (offerUp ? 5 : 20)) throw new Error("The AI's reply came back empty or unreadable.");
  const subject = String(parsed.subject ?? "").trim() || `Your inquiry${lead.vehicle ? ` about the ${lead.vehicle}` : ""} at ${dealership.name}`;
  return { subject: subject.slice(0, 150), body: body.slice(0, 4000), leaked: guarded.leaked };
}

export async function listReplies(): Promise<{ drafts: AiReply[]; history: AiReply[] }> {
  const sql = await readyDb();
  if (!sql) return { drafts: [], history: [] };
  const [drafts, history] = await Promise.all([
    sql`select * from ai_replies where status = 'draft' order by lead_received_at asc nulls last limit 50`,
    sql`select * from ai_replies where status <> 'draft' and created_at >= ${dataStartDate()} order by coalesce(sent_at, created_at) desc limit 100`,
  ]);
  return { drafts: drafts.map(toReply), history: history.map(toReply) };
}

export async function replyCounts(since: Date): Promise<{ waiting: number; sent: number }> {
  const sql = await readyDb();
  if (!sql) return { waiting: 0, sent: 0 };
  const [row] = await sql`select count(*) filter (where status = 'draft')::int as waiting,
    count(*) filter (where status = 'sent' and sent_at >= ${since})::int as sent from ai_replies
    where status = 'draft' or sent_at >= ${since}`; // not the whole table: this runs on every Dashboard load
  return { waiting: row.waiting, sent: row.sent };
}

/** Sends one approved draft (with any edits the person made). */
export async function sendReply(id: number, edits: { subject: string; body: string }, staffName: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "The database isn't connected." };
  const subject = edits.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 150);
  const body = edits.body.trim().slice(0, 6000);
  if (!subject || body.length < 4) return { ok: false, error: "Write a subject and a message first." };
  // Claim the draft first, so two people clicking Send at once can't send it twice.
  const [row] = await sql`update ai_replies set status = 'sending', subject = ${subject}, body = ${body} where id = ${id} and status = 'draft' returning *`;
  if (!row) return { ok: false, error: "This reply was already sent or discarded." };
  // Never email someone who asked to unsubscribe, even from a draft written earlier.
  const [stopped] = await sql`select 1 from customers where lower(email) = ${String(row.to_email).toLowerCase()} and email_optout limit 1`;
  if (stopped) {
    await sql`update ai_replies set status = 'discarded', error = 'This customer asked to stop emails.' where id = ${id}`;
    return { ok: false, error: "This customer asked to stop emails, so the reply wasn't sent." };
  }
  const connection = await loadGmailConnection(undefined);
  if (!canSendFrom(connection)) {
    await sql`update ai_replies set status = 'draft' where id = ${id}`;
    return { ok: false, error: "Gmail needs permission to send. Go to Settings and click Reconnect Gmail." };
  }
  // Every email says who it's from and how to stop (added here, so edited drafts get it too).
  // OfferUp chats are texts to the customer, so those go out as plain short messages without the footer.
  const fullBody = /unsubscribe/i.test(body) || isOfferUp(row.provider, row.to_email) ? body : `${body}\n\n${EMAIL_FOOTER}`;
  const result = await withGmail((gmail) => gmail.send({
    to: row.to_email, subject, body: fullBody, fromName: dealership.name,
    threadId: row.thread_id, inReplyTo: row.in_reply_to, references: row.references_header,
  }), connection);
  if (result.status !== "ok") {
    await sql`update ai_replies set status = 'draft', error = ${result.status === "error" ? result.message : "Gmail isn't connected."} where id = ${id}`;
    return { ok: false, error: result.status === "error" ? result.message : "Gmail isn't connected." };
  }
  await sql`update ai_replies set status = 'sent', sent_at = now(), sent_by = ${staffName}, gmail_id = ${result.data}, error = null where id = ${id}`;
  if (row.customer_key) await logActivity(row.customer_key, "email", `${row.kind === "reply" ? "AI answered their email" : row.kind === "followup" ? "AI follow-up email sent" : "AI email sent"}: ${subject}`, staffName).catch(() => undefined);
  if (row.customer_key) {
    const { autoNote } = await import("@/lib/pipeline/store");
    const auto = /^AI\b/.test(staffName);
    await autoNote(row.customer_key, auto ? "note" : "followed_up", `${auto ? "Emailed them" : "Sent an email"}: "${subject.slice(0, 90)}"`, auto ? "AI" : staffName);
  }
  return { ok: true };
}

export async function discardReply(id: number): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  const rows = await sql`update ai_replies set status = 'discarded' where id = ${id} and status = 'draft' returning id`;
  return rows.length > 0;
}

export type LeadOutcome = { leadId: string; customerKey: string | null; name: string | null; email: string | null; vehicle: string | null; provider: string | null;
  receivedAt: number; outcome: "drafted" | "sent" | "skipped" | "discarded" | "waiting" | "no_email"; reason: string };

/** Every lead from the last 2 days (since the AI start day) and what the AI did with it, in plain words. */
export async function recentLeadOutcomes(): Promise<LeadOutcome[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const since = new Date(Math.max(aiStartDate().getTime(), Date.now() - 2 * 86400_000));
  const rows = await sql`
    select l.message_id, l.customer_key, l.name, l.email, l.vehicle, l.provider, l.received_at, r.status as reply_status, r.error as reply_error, r.sent_by
    from leads l left join ai_replies r on r.lead_id = l.message_id
    where not l.ignored and l.received_at >= ${since} and coalesce(l.email, '') <> '' -- no email address: nothing to email, so not listed here
    order by l.received_at desc limit 40`;
  const hours = await aiHoursOpen();
  const hoursText = await aiHoursText();
  const opening = await aiNextOpening();
  const configured = aiConfigured();
  return rows.map((r) => {
    const base = { leadId: r.message_id, customerKey: (r.customer_key as string | null) ?? null, name: r.name, email: r.email, vehicle: r.vehicle, provider: r.provider, receivedAt: new Date(r.received_at).getTime() };
    if (r.reply_status === "draft") return { ...base, outcome: "drafted" as const, reason: "Reply written, waiting for you above" };
    if (r.reply_status === "sent" || r.reply_status === "sending") return { ...base, outcome: "sent" as const, reason: `Reply sent${r.sent_by ? ` by ${r.sent_by}` : ""}` };
    if (r.reply_status === "skipped") return { ...base, outcome: "skipped" as const, reason: r.reply_error ?? "Skipped" };
    if (r.reply_status === "discarded") return { ...base, outcome: "discarded" as const, reason: r.reply_error ?? "Discarded" };
    if (!r.email) return { ...base, outcome: "no_email" as const, reason: "No email address in this lead (often a phone-call or history-report lead), so there's no one to email" };
    if (!configured) return { ...base, outcome: "waiting" as const, reason: "The AI key isn't set up in Vercel" };
    if (!hours) return { ...base, outcome: "waiting" as const, reason: `Arrived outside AI hours (${hoursText}); the reply is written ${opening}` };
    return { ...base, outcome: "waiting" as const, reason: "Will be written on the next check (every 5 minutes)" };
  });
}


export type ReplyStats = {
  days: number; sent: number; sentLeads: number; sentReplies: number; waiting: number; discarded: number; skipped: number; failed: number;
  reasons: { reason: string; n: number }[];
};
/** What the AI did with emails over the last `days` days, counted by what happened to each. */
export async function replyStats(days = 30): Promise<ReplyStats> {
  const empty: ReplyStats = { days, sent: 0, sentLeads: 0, sentReplies: 0, waiting: 0, discarded: 0, skipped: 0, failed: 0, reasons: [] };
  const sql = await readyDb();
  if (!sql) return empty;
  const since = new Date(Math.max(Date.now() - days * 86400_000, dataStartDate().getTime()));
  const [[c], reasons] = await Promise.all([
    sql`select count(*) filter (where status in ('sent', 'sending'))::int as sent,
        count(*) filter (where status in ('sent', 'sending') and kind = 'lead')::int as sent_leads,
        count(*) filter (where status in ('sent', 'sending') and kind = 'reply')::int as sent_replies,
        count(*) filter (where status = 'draft')::int as waiting, count(*) filter (where status = 'discarded')::int as discarded,
        count(*) filter (where status = 'skipped')::int as skipped, count(*) filter (where status = 'failed')::int as failed
        from ai_replies where created_at >= ${since}`,
    sql`select coalesce(nullif(error, ''), 'No reason recorded') as reason, count(*)::int as n from ai_replies
        where status in ('skipped', 'discarded') and created_at >= ${since} group by 1 order by n desc limit 6`,
  ]);
  return { days, sent: c.sent, sentLeads: c.sent_leads, sentReplies: c.sent_replies, waiting: c.waiting, discarded: c.discarded, skipped: c.skipped, failed: c.failed,
    reasons: reasons.map((r) => ({ reason: r.reason as string, n: r.n as number })) };
}
