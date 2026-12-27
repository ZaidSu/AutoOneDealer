// Texting: conversations with customers, STOP/START handling, and AI replies that sound like a real salesperson.
// Every text (sent, received, or an AI draft waiting for approval) is a row in sms_messages.
import { plainPunctuation } from "./gsm";
import { CARZING_FROM } from "@/lib/parsers/carzing";
import { typingDelayMs } from "@/lib/ai/typing";
import { firstTextBody } from "@/lib/sms/first-text";
import { CONVERSATION_RULES, DEPOSIT_RULES, isNoReply, riskyPromise, staySilentAfter } from "@/lib/ai/status-rules";
import { dealershipFacts } from "@/lib/ai/facts";
import { reviewLink } from "@/lib/ai/links";
import { askClaude, aiConfigured } from "@/lib/ai/claude";
import { getAiTraining, getDealershipInfo } from "@/lib/ai/settings";
import { logActivity } from "@/lib/crm/queries";
import { readyDb, trace } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/db/data";
import { aiStartDate, dealership } from "@/lib/dealership";
import { aiHoursOpen } from "@/lib/ai/schedule";
import { stamp } from "@/lib/ai/calendar";
import { channelOn } from "@/lib/ai/switches";
import { actOnConversation } from "@/lib/ai/conversation-actions";
import { guardReply, isBlankText, isReaction, OUTPUT_RULE } from "@/lib/ai/reply-guard";
import { quietHoursNow } from "@/lib/ai/hours";
import { availabilityNote } from "@/lib/inventory";
import { keywordFor } from "./keywords";
import { cleanDays, cleanFollowupMessage, FOLLOWUP_WINDOW_DAYS, followupState, renderFollowupMessage, type FollowupState } from "./followup-rules";
import { sendSms, tenDigits, toE164, twilioConfigured } from "./twilio";
import { isTollFree } from "@/lib/parsers/contact";
import { blockedMessage, blockingFailure, isNumberProblem, type FailedText } from "./block-rules";
import { alsoAskedNote, autoTextAllowed, type AutoKind } from "./double-text";

export type TextMessage = {
  id: number; customerKey: string | null; phone: string; direction: "in" | "out"; body: string;
  status: "draft" | "sending" | "queued" | "sent" | "delivered" | "failed" | "received" | "discarded";
  ai: boolean; sentBy: string | null; error: string | null; at: number;
};
const toMessage = (r: Record<string, unknown>): TextMessage => ({
  id: Number(r.id), customerKey: (r.customer_key as string) ?? null, phone: r.phone as string, direction: r.direction as "in" | "out",
  body: r.body as string, status: r.status as TextMessage["status"], ai: Boolean(r.ai), sentBy: (r.sent_by as string) ?? null,
  error: (r.error as string) ?? null, at: new Date((r.sent_at ?? r.created_at) as string).getTime(),
});

export const OPT_IN_MESSAGE = `${dealership.name}: You're now subscribed to messages about your vehicle inquiry. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.`;

// ---- settings ----
export async function getAutoText(): Promise<boolean> {
  return (await getSetting("ai_auto_text").catch(() => null)) === "on";
}
export async function setAutoText(on: boolean) {
  await setSetting("ai_auto_text", on ? "on" : "off");
}

/** On: a new lead that includes a phone number also gets a first text (as well as the AI email). Off by default. */
export async function getTextNewLeads(): Promise<boolean> {
  return (await getSetting("ai_text_new_leads").catch(() => null)) === "on";
}
export async function setTextNewLeads(on: boolean) {
  await setSetting("ai_text_new_leads", on ? "on" : "off");
}

// ---- customers and opt-outs ----
/** The customer for a phone number, creating a basic one if this person has only ever texted. */
export async function customerForPhone(e164: string): Promise<string | null> {
  const sql = await readyDb();
  if (!sql) return null;
  const ten = tenDigits(e164);
  const [found] = await sql`select key from customers where phone = ${ten} or key = ${`p-${ten}`} order by (key = ${`p-${ten}`}) desc limit 1`;
  if (found) return found.key;
  const key = `p-${ten}`;
  await sql`insert into customers (key, phone, status, first_seen, last_seen, search) values (${key}, ${ten}, 'new', now(), now(), ${ten})
    on conflict (key) do update set last_seen = now()`;
  return key;
}

export async function isOptedOut(e164: string): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  const [row] = await sql`select 1 from sms_optouts where phone = ${e164}`;
  return Boolean(row);
}

// ---- reading ----
export async function threadFor(customerKey: string, phone: string | null): Promise<TextMessage[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const e164 = toE164(phone);
  // The newest 300 (a very long conversation used to show its oldest 300 and miss the latest texts), shown oldest first.
  const rows = await sql`select * from sms_messages where status <> 'discarded' and (customer_key = ${customerKey} ${e164 ? sql`or phone = ${e164}` : sql``})
    order by coalesce(sent_at, created_at) desc limit 300`;
  return rows.map(toMessage).reverse();
}

/** A tiny fingerprint of a conversation: it changes when a text arrives, is sent, delivered, fails, or a draft comes or goes.
 *  The open conversation asks for this every few seconds and downloads the whole thread only when it changed. */
export async function threadVersion(customerKey: string, phone: string | null): Promise<string> {
  const sql = await readyDb();
  if (!sql) return "";
  const e164 = toE164(phone);
  const [r] = await sql`select count(*)::int as n, coalesce(max(id), 0)::text as m,
      count(*) filter (where status = 'delivered')::int as d, count(*) filter (where status = 'failed')::int as f,
      count(*) filter (where status = 'draft')::int as w, count(*) filter (where status in ('sending', 'queued', 'sent'))::int as s
    from sms_messages where status <> 'discarded' and (customer_key = ${customerKey} ${e164 ? sql`or phone = ${e164}` : sql``})`;
  return `${r.n}.${r.m}.${r.d}.${r.f}.${r.w}.${r.s}`;
}

export type Conversation = { customerKey: string | null; phone: string; name: string | null; last: TextMessage; waiting: boolean; unread: boolean };
export async function listConversations(limit = 100): Promise<Conversation[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`
    select distinct on (m.phone) m.*, c.name as customer_name,
      exists (select 1 from sms_messages d where d.phone = m.phone and d.status = 'draft') as has_draft
    from sms_messages m left join customers c on c.key = m.customer_key
    where m.status <> 'discarded'
    order by m.phone, (m.status = 'draft') asc, coalesce(m.sent_at, m.created_at) desc`;
  return rows
    .map((r) => ({ customerKey: r.customer_key, phone: r.phone, name: r.customer_name ?? null, last: toMessage(r), waiting: Boolean(r.has_draft), unread: r.direction === "in" }))
    .sort((a, b) => b.last.at - a.last.at).slice(0, limit);
}

export async function textCounts(since: Date): Promise<{ sent: number; waiting: number; sentThisMonthBy?: number }> {
  const sql = await readyDb();
  if (!sql) return { sent: 0, waiting: 0 };
  const [row] = await sql`select count(*) filter (where direction = 'out' and status in ('sent', 'delivered', 'queued') and sent_at >= ${since})::int as sent,
    count(*) filter (where status = 'draft')::int as waiting from sms_messages
    where status = 'draft' or sent_at >= ${since}`; // not the whole table: this runs on every Dashboard load
  return { sent: row.sent, waiting: row.waiting };
}

// ---- sending ----
/** Why this number must not be texted again (a text to it already failed, or it is a company line), or null.
 *  A text FROM them, or one that was delivered, after the failure turns texting back on. */
export async function textBlock(e164: string): Promise<{ error: string; message: string } | null> {
  if (isTollFree(tenDigits(e164))) {
    const error = "it's a toll-free company number, not a customer";
    return { error, message: `AutoDash doesn't text this number: ${error}.` };
  }
  const sql = await readyDb();
  if (!sql) return null;
  const rows = await sql`select error, coalesce(sent_at, created_at) as at from sms_messages where phone = ${e164} and direction = 'out' and status = 'failed' order by id desc limit 20`;
  if (!rows.length) return null;
  const [good] = await sql`select max(coalesce(sent_at, created_at)) as at from sms_messages where phone = ${e164} and (direction = 'in' or status = 'delivered')`;
  const failures: FailedText[] = rows.map((r) => ({ error: (r.error as string) ?? null, at: new Date(r.at as string).getTime() }));
  const hit = blockingFailure(failures, good?.at ? new Date(good.at as string).getTime() : null);
  return hit ? { error: hit.error ?? "not delivered", message: blockedMessage(hit.error) } : null;
}

function statusUrl(): string | undefined {
  const base = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return base ? `${base.replace(/\/$/, "")}/api/sms/status` : undefined;
}

/** How many texts we sent this person since they last wrote to us (the number, or the same customer on another number). */
async function sentSinceTheyWrote(sql: NonNullable<Awaited<ReturnType<typeof readyDb>>>, e164: string, key: string | null): Promise<number> {
  const who = () => (key ? sql`(phone = ${e164} or customer_key = ${key})` : sql`phone = ${e164}`);
  const [r] = await sql`select count(*)::int as n from sms_messages
    where direction = 'out' and status in ('sent', 'delivered', 'queued') and ${who()}
      and coalesce(sent_at, created_at) > coalesce((select max(coalesce(sent_at, created_at)) from sms_messages where direction = 'in' and ${who()}), 'epoch'::timestamptz)`;
  return Number(r?.n ?? 0);
}

/** Sends a text (or an approved draft). The first text ever to a number says how to opt out.
 *  `kind` marks a text the AI sends by itself: it is checked against the no-double-texting rule (see double-text.ts). */
export async function sendText(opts: { customerKey: string | null; phone: string; body: string; sentBy: string; ai?: boolean; draftId?: number; kind?: AutoKind }):
  Promise<{ ok: true; message: TextMessage } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "The database isn't connected." };
  if (!twilioConfigured()) return { ok: false, error: "Texting isn't set up yet. Add the TWILIO_ settings in Vercel." };
  const e164 = toE164(opts.phone);
  if (!e164) return { ok: false, error: "This phone number can't get texts. It looks mistyped (US area codes never start with 0 or 1), so check it with the customer." };
  if (await isOptedOut(e164)) return { ok: false, error: "This customer replied STOP. They can't be texted unless they reply START." };
  const blocked = await textBlock(e164);
  if (blocked) return { ok: false, error: blocked.message };
  // The AI never double texts: this is the last check before a text it sends by itself goes out, whatever started it.
  // (A person clicking Send is their own decision, so this only applies to "AI (automatic)".)
  if (opts.kind && opts.sentBy === "AI (automatic)") {
    const verdict = autoTextAllowed(opts.kind, await sentSinceTheyWrote(sql, e164, opts.customerKey));
    if (!verdict.ok) {
      if (opts.draftId) await sql`update sms_messages set status = 'discarded', error = ${`Not sent: ${verdict.why}`} where id = ${opts.draftId} and status = 'draft'`;
      if (opts.customerKey) await logActivity(opts.customerKey, "note", `AI text not sent: ${verdict.why}.`, null).catch(() => undefined);
      return { ok: false, error: `Not sent: ${verdict.why}.` };
    }
  }
  let body = plainPunctuation(opts.body.trim()).slice(0, 1200); // plain quotes and dashes keep a text at 160 characters per segment instead of 70
  if (body.length < 2) return { ok: false, error: "Write a message first." };
  if (/\bfile:\/\/|\b[a-z]:\\(?:users|documents)/i.test(body)) return { ok: false, error: "That link points to a file on your own computer, so the customer can't open it. Paste a web link instead (for a Carfax, use the link from carfax.com)." };
  const [earlier] = await sql`select 1 from sms_messages where phone = ${e164} and direction = 'out' and status in ('sent', 'delivered', 'queued') limit 1`;
  const [theyFirst] = earlier ? [undefined] : await sql`select 1 from sms_messages where phone = ${e164} and direction = 'in' limit 1`;
  // A customer who texted us first already knows who we are, so no business name in front. A text we start says who it is from.
  body = firstTextBody(body, { dealerName: dealership.name, sentBefore: Boolean(earlier), theyTextedFirst: Boolean(theyFirst) });

  // Claim the draft (so two people can't send it twice), or add a new row.
  const [row] = opts.draftId
    ? await sql`update sms_messages set status = 'sending', body = ${body}, sent_by = ${opts.sentBy} where id = ${opts.draftId} and status = 'draft' returning *`
    : await sql`insert into sms_messages (customer_key, phone, direction, body, status, ai, sent_by) values (${opts.customerKey}, ${e164}, 'out', ${body}, 'sending', ${Boolean(opts.ai)}, ${opts.sentBy}) returning *`;
  if (!row) return { ok: false, error: "This reply was already sent or discarded." };
  try {
    const result = await sendSms(e164, body, statusUrl());
    const [done] = await sql`update sms_messages set status = ${result.status === "queued" || result.status === "accepted" ? "queued" : "sent"}, twilio_sid = ${result.sid}, sent_at = now(), error = null where id = ${row.id} returning *`;
    if (opts.customerKey) await logActivity(opts.customerKey, "text", `${row.ai ? "AI text" : "Text"}: ${body.slice(0, 200)}`, opts.sentBy).catch(() => undefined);
    // A text someone on the team sent (their own, or an AI draft they approved) counts as following up on the Customer Board.
    if (opts.customerKey && opts.sentBy && !/^AI\b/.test(opts.sentBy)) {
      const { autoNote } = await import("@/lib/pipeline/store");
      await autoNote(opts.customerKey, "followed_up", `Texted: "${body.slice(0, 90)}${body.length > 90 ? "…" : ""}"`, opts.sentBy);
    }
    return { ok: true, message: toMessage(done) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't send the text.";
    // If the number itself is the problem, it is marked failed and never tried again. If the problem is on our side (login,
    // connection), a draft goes back to waiting so it can be sent once that's fixed.
    const theirNumber = Boolean((error as { numberProblem?: boolean })?.numberProblem);
    await sql`update sms_messages set status = ${opts.draftId && !theirNumber ? "draft" : "failed"}, error = ${theirNumber ? message : `Not sent (our side): ${message}`} where id = ${row.id}`;
    return { ok: false, error: message };
  }
}

export async function discardDraft(id: number): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  return (await sql`update sms_messages set status = 'discarded' where id = ${id} and status = 'draft' returning id`).length > 0;
}

// ---- receiving ----
/** Saves an incoming text and handles STOP/START (Twilio sends the standard STOP/HELP replies itself). */
export async function receiveText(from: string, body: string, sid: string): Promise<{ customerKey: string | null; keyword: "stop" | "start" | "help" | null; phone: string } | null> {
  const sql = await readyDb();
  const e164 = toE164(from);
  if (!sql || !e164) return null;
  const customerKey = await customerForPhone(e164);
  await sql`insert into sms_messages (customer_key, phone, direction, body, status, sent_at, twilio_sid) values (${customerKey}, ${e164}, 'in', ${body.slice(0, 2000)}, 'received', now(), ${sid})
    on conflict (twilio_sid) do nothing`;
  if (customerKey) await sql`update customers set last_seen = now() where key = ${customerKey}`.catch(() => undefined);
  const keyword = keywordFor(body, await isOptedOut(e164));
  if (keyword === "stop") {
    await sql`insert into sms_optouts (phone) values (${e164}) on conflict do nothing`;
    await sql`update sms_messages set status = 'discarded' where phone = ${e164} and status = 'draft'`;
    if (customerKey) await logActivity(customerKey, "note", "Replied STOP: no more texts", null).catch(() => undefined);
    if (customerKey) await (await import("@/lib/pipeline/store")).autoNote(customerKey, "note", "Replied STOP: they can't be texted anymore", "AutoDash");
    return { customerKey, keyword: "stop", phone: e164 };
  }
  if (keyword === "start") {
    await sql`delete from sms_optouts where phone = ${e164}`;
    return { customerKey, keyword: "start", phone: e164 };
  }
  return { customerKey, keyword, phone: e164 };
}

export async function updateStatus(sid: string, status: string, errorCode?: string) {
  const sql = await readyDb();
  if (!sql || !sid) return;
  const mapped = status === "delivered" ? "delivered" : status === "failed" || status === "undelivered" ? "failed" : status === "sent" ? "sent" : null;
  if (!mapped) return;
  const { explainTwilioError } = await import("./twilio");
  const error = mapped === "failed" ? explainTwilioError(errorCode, `Not delivered (error ${errorCode ?? "unknown"})`) : null;
  const known = [21211, 21614, 30003, 30005, 30006].includes(Number(errorCode));
  const full = error && known ? `${error.replace(/\.$/, "")} (error ${Number(errorCode)})` : error;
  const [row] = await sql`update sms_messages m set status = ${mapped}, error = ${full}
    from (select id, status as was from sms_messages where twilio_sid = ${sid} for update) old
    where m.id = old.id and old.was <> 'delivered' returning m.customer_key, m.phone, old.was`;
  // The first time a number fails, say so on the customer's page: the AI won't try it again.
  if (row && mapped === "failed" && row.was !== "failed" && isNumberProblem(full)) {
    await sql`update sms_messages set status = 'discarded' where phone = ${row.phone} and status = 'draft' and ai`;
    if (row.customer_key) {
      const note = `Text didn't arrive (${(full ?? "").replace(/\.$/, "")}). AutoDash stopped texting this number: call or email instead.`;
      await logActivity(row.customer_key as string, "note", note, null).catch(() => undefined);
      await (await import("@/lib/pipeline/store")).autoNote(row.customer_key as string, "note", note, "AutoDash");
    }
  }
}

// ---- AI replies ----
/** Has the AI write a reply to the latest text from this customer. Sends it if automatic texting is on (during AI
 *  hours), otherwise leaves it as a draft for someone to check. Returns what happened. */
export async function aiReplyToText(customerKey: string | null, phone: string, { force = false } = {}): Promise<"drafted" | "sent" | "skipped"> {
  const result = await replyToText(customerKey, phone, { force });
  // Remember that these texts were looked at, so the timer's catch-up doesn't look again.
  const sql = await readyDb();
  const e164 = toE164(phone);
  if (sql && e164) await sql`update sms_messages set ai_checked = true where phone = ${e164} and direction = 'in' and not ai_checked`.catch(() => undefined);
  return result;
}

async function replyToText(customerKey: string | null, phone: string, { force }: { force: boolean }): Promise<"drafted" | "sent" | "skipped"> {
  const sql = await readyDb();
  const e164 = toE164(phone);
  if (!sql || !e164 || !aiConfigured()) return "skipped";
  if (!force && !(await channelOn("text"))) return "skipped"; // AI texts switched off: staff handle texts by hand
  if (await isOptedOut(e164)) return "skipped";
  if (await textBlock(e164)) return "skipped";
  if (!force && customerKey) {
    const [paused] = await sql`select 1 from customers where key = ${customerKey} and ai_paused`;
    if (paused) return "skipped"; // the AI is switched off for this customer
  }
  const thread = (await sql`select * from sms_messages where phone = ${e164} and status not in ('discarded', 'draft', 'failed') order by coalesce(sent_at, created_at) desc limit 20`).map(toMessage).reverse();
  const last = thread.at(-1);
  if (!last || (last.direction !== "in" && !force)) return "skipped"; // only answer when the customer is waiting
  if (last && /^(STOP|START|HELP|INFO|UNSUBSCRIBE|CANCEL|END|QUIT)\W*$/i.test(last.body.trim())) return "skipped";
  // Just "Okay" / "Thanks" / a thumbs-up after a message that asked nothing: nothing to answer (staff texts count too).
  if (!force && last.direction === "in") {
    const before = thread.slice(0, -1).reverse().find((m) => m.direction !== "in");
    if (staySilentAfter(last.body, before?.body)) return "skipped";
    // A "Liked …" reaction is not a message, and a text with no words is usually a picture the AI can't see: a person answers it.
    if (isReaction(last.body)) return "skipped";
    if (isBlankText(last.body)) {
      if (customerKey) await logActivity(customerKey, "note", "Sent a picture or a text with no words: the AI left it for the team", null).catch(() => undefined);
      return "skipped";
    }
  }

  const [customer] = customerKey ? await sql`select * from customers where key = ${customerKey}` : [];
  const [summary] = customerKey ? await sql`select summary from customer_summaries where customer_key = ${customerKey}` : [];
  const [info, training] = await Promise.all([getDealershipInfo(), getAiTraining()]);
  const firstName = String(customer?.name ?? "").trim().split(/\s+/)[0] || null;
  const now = stamp(Date.now(), dealership.timeZone);
  const line = (m: { direction: string; body: string; at: number }) => `[${stamp(m.at, dealership.timeZone)}] ${m.direction === "in" ? "Customer" : "Dealership"}: ${m.body}`;

  const system = `You text customers for ${dealership.name}, a used car dealership in the Dallas area. Text the way a friendly, sharp salesperson actually texts:
- Short: usually 1 to 3 sentences, under 300 characters. One message, no lists, no markdown, no emojis unless the customer used them first.
- Natural and warm, not stiff or salesy. Use their first name sometimes, not every message. Contractions are good. Never start with "Great question" or "Certainly".
- Answer what they asked using only the facts below. Never make up prices, financing approvals, rates, payments or trade-in values; if you don't know, say you'll check with the team and they'll get back to them. For availability, use the CARS ON OUR LOT list and the LIVE INVENTORY CHECK below: if they ask about a car that is on the list, say it's available and give the price, mileage and link. Only say you'll check with the team if there is no list or check at all.
- Keep things moving toward a visit or a call: offer specific times when it fits. When they pick a day and time to come in, confirm it back clearly with the weekday, date and time, like "Tuesday, Oct 20 at 6:00 PM": it gets booked automatically. Take the date ONLY from the CALENDAR in the prompt (never work out a date yourself). If they only say a weekday, use the next one on the calendar and say the full date so they can correct you. Each message in the conversation shows when it was sent: a customer's "tomorrow" or "Tuesday" counts from that message, not from now. If the time they pick is outside our opening hours, offer the closest time we are open. If they want to talk to a person, or you can't answer something, offer to have a sales rep call them; if they say yes, tell them a rep will call soon (the team is alerted automatically).
- Don't claim to be a person. If they ask whether they're talking to a bot, say you're the dealership's assistant and a team member can call them.
${DEPOSIT_RULES}
${CONVERSATION_RULES}
- Follow the dealership's instructions below. If the prompt says the dealership is CLOSED right now, its closed-hours rules come first: never push a call or a visit right now, and say the team will follow up when we open.
${OUTPUT_RULE}`;
  const stillForSale = await availabilityNote(customer?.last_vehicle, { phone: info.phone });
  const prompt = `NOW: ${now} (Dallas time)
${dealershipFacts(info, training)}

${stillForSale ? `${stillForSale}\n\n` : ""}CUSTOMER: ${firstName ?? "name unknown"}${customer?.last_vehicle ? `, interested in ${customer.last_vehicle}` : ""}${customer?.status ? `, status ${customer.status}` : ""}
WHAT'S HAPPENED SO FAR: ${summary?.summary ?? "no summary yet"}

TEXT CONVERSATION (oldest first):
${thread.map(line).join("\n")}

Write the dealership's next text.`;
  const guarded = guardReply(await askClaude({ system, prompt, maxTokens: 300 }), { dealerName: dealership.name });
  const reply = guarded.text.slice(0, 600);
  if (guarded.noReply || reply.length < 2 || isNoReply(reply)) return "skipped"; // nothing left to say (the customer said goodbye)

  // If they agreed to a visit time or asked for a sales rep, book it / alert the dealership (never blocks the reply).
  await actOnConversation({
    customerKey, name: customer?.name ?? null, phone: customer?.phone ?? e164, email: customer?.email ?? null, vehicle: customer?.last_vehicle ?? null, channel: "text",
    conversation: `${thread.map(line).join("\n")}\nDealership (reply being sent now): ${reply}`,
    sentAt: last.direction === "in" ? last.at : undefined,
  });
  // One waiting draft per conversation: a newer customer text replaces the older draft.
  await sql`update sms_messages set status = 'discarded' where phone = ${e164} and status = 'draft'`;
  const [draft] = await sql`insert into sms_messages (customer_key, phone, direction, body, status, ai) values (${customerKey}, ${e164}, 'out', ${reply}, 'draft', true) returning id`;
  // Everything they wrote since our last text (they often send two or three in a row).
  const asked = thread.slice(thread.map((m) => m.direction).lastIndexOf("out") + 1).map((m) => m.body).join("\n");
  const risk = riskyPromise(reply, asked, { financeHandoff: true }) ?? (guarded.leaked ? "contained the AI's own notes, which were cut out" : null);
  if (risk) {
    trace("sms", `AI reply held for the team (${risk})`);
    await sql`update sms_messages set error = ${`held: ${risk}`} where id = ${Number(draft.id)}`.catch(() => undefined);
    if (customerKey) await logActivity(customerKey, "note", `AI reply waiting for a person to check (${risk})`, null).catch(() => undefined);
    if (customerKey) await (await import("@/lib/pipeline/store")).autoNote(customerKey, "note", `Wrote a reply but held it for a person to check (${risk})`, "AI");
  }
  if (!risk && (await getAutoText()) && (await aiHoursOpen())) {
    // Take a moment to "type", like a person would. If staff handled the draft meanwhile, or the customer texted again, don't send.
    const wait = force ? 0 : typingDelayMs(reply, info.typingSpeed);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      const [still] = await sql`select status from sms_messages where id = ${Number(draft.id)}`;
      const [newer] = await sql`select 1 from sms_messages where phone = ${e164} and direction = 'in' and created_at > (select created_at from sms_messages where id = ${Number(draft.id)}) limit 1`;
      if (still?.status !== "draft" || newer) return "skipped";
    }
    const sent = await sendText({ customerKey, phone: e164, body: reply, sentBy: "AI (automatic)", ai: true, draftId: Number(draft.id), kind: "reply" });
    trace("sms", `AI reply ${sent.ok ? "sent" : `left as draft: ${sent.error}`}`);
    return sent.ok ? "sent" : "drafted";
  }
  return "drafted";
}

// ---- texts that arrived while the AI was off ----
/** Customers who texted outside AI hours (or when the AI hit a problem) still get their answer once it is working again. */
export async function catchUpTexts({ max = 3 } = {}): Promise<{ answered: number; waiting: string | null }> {
  if (!twilioConfigured() || !aiConfigured()) return { answered: 0, waiting: "Texting or the AI isn't set up." };
  if (!(await channelOn("text"))) return { answered: 0, waiting: "AI texts are switched off." };
  if (!(await aiHoursOpen())) return { answered: 0, waiting: "Outside AI hours." };
  if (quietHoursNow(new Date(), dealership.timeZone)) return { answered: 0, waiting: "Quiet hours." };
  const sql = await readyDb();
  if (!sql) return { answered: 0, waiting: "The database isn't connected." };
  // Only the newest text in a conversation, a few minutes old (the live reply gets to go first), with nothing after it.
  const rows = await sql`
    select m.id, m.customer_key, m.phone, m.body from sms_messages m
    where m.direction = 'in' and not m.ai_checked and m.created_at > now() - interval '40 hours' and m.created_at < now() - interval '3 minutes'
      and not exists (select 1 from sms_messages x where x.phone = m.phone and x.id > m.id)
      and not exists (select 1 from activities a where a.customer_key = m.customer_key and a.kind = 'call' and a.staff is not null and a.created_at > m.created_at)
    order by m.id asc limit ${max}`;
  let answered = 0;
  for (const row of rows) {
    const body = String(row.body ?? "");
    const automated = /carfax/i.test(body) && /\blead\b|new customer|shopper/i.test(body);
    if (automated || keywordFor(body, false)) {
      await sql`update sms_messages set ai_checked = true where id = ${row.id}`;
      continue;
    }
    try {
      const result = await aiReplyToText((row.customer_key as string) ?? null, row.phone as string);
      if (result !== "skipped") answered++;
    } catch (error) {
      // One conversation that fails mustn't block the others; it is tried again on the next run.
      console.error("[autodash:sms] couldn't catch up on a text:", error instanceof Error ? error.message : error);
    }
  }
  return { answered, waiting: null };
}

// ---- first text to a new lead ----
/** Writes one short first text to each new lead that has a phone number (from the AI start day on, at most 2 days old).
 *  Sends it if automatic texting is on, otherwise leaves a draft. Each lead is only handled once. */
export async function textNewLeads({ max = 3 } = {}): Promise<{ drafted: number; sent: number; skipped: number; waiting: string | null }> {
  const none = { drafted: 0, sent: 0, skipped: 0 };
  if (!twilioConfigured()) return { ...none, waiting: "Twilio isn't connected yet." };
  if (!aiConfigured()) return { ...none, waiting: "The AI key isn't set up." };
  if (!(await getTextNewLeads())) return { ...none, waiting: "Texting new leads is switched off." };
  if (!(await channelOn("text"))) return { ...none, waiting: "AI texts are switched off." };
  if (!(await aiHoursOpen())) return { ...none, waiting: "Outside AI hours." };
  if (quietHoursNow(new Date(), dealership.timeZone)) return { ...none, waiting: "Quiet hours: first texts go out from 8 AM to 9 PM." };
  const sql = await readyDb();
  if (!sql) return { ...none, waiting: "The database isn't connected." };
  const since = new Date(Math.max(aiStartDate().getTime(), Date.now() - 2 * 86400_000));
  const sinceCarZing = new Date(Math.max(aiStartDate().getTime(), CARZING_FROM.getTime())); // see replies.ts
  const leads = await sql`
    select * from leads where not ignored and not sms_handled and phone is not null and phone <> ''
      and (received_at >= ${since} or (provider = 'CarZing' and received_at >= ${sinceCarZing}
        -- an older CarZing lead is skipped if someone on the team already texted them, they bought, or they have a visit booked
        and (customer_key is null or (not exists (select 1 from customers cu where cu.key = leads.customer_key and cu.purchased_at is not null)
        and not exists (select 1 from sms_messages sm where sm.customer_key = leads.customer_key and sm.direction = 'out' and not sm.ai and sm.status <> 'discarded')
        and not exists (select 1 from appointments ap where ap.customer_key = leads.customer_key)))))
    order by received_at asc limit ${max}`;
  if (!leads.length) return { ...none, waiting: null };

  const [info, training, autoText] = await Promise.all([getDealershipInfo(), getAiTraining(), getAutoText()]);
  const out = { ...none };
  for (const lead of leads) {
    const done = () => sql`update leads set sms_handled = true where message_id = ${lead.message_id}`;
    const e164 = toE164(lead.phone);
    if (!e164 || (await isOptedOut(e164))) { await done(); out.skipped++; continue; }
    // A CarCode shopper is already texting with us inside CarCode; a second text from another number confuses them, and
    // CarCode asks dealers to check there for a STOP first. The team answers in CarCode.
    if (/carcode/i.test(`${lead.type ?? ""} ${lead.view_url ?? ""}`)) { await done(); out.skipped++; continue; }
    const key = (lead.customer_key as string | null) ?? (await customerForPhone(e164));
    const [paused] = key ? await sql`select 1 from customers where key = ${key} and ai_paused` : [];
    // Someone we've already texted (or who texted us) is in a conversation, so no cold first text. "Someone" is the PERSON, not
    // just the number: a shopper who asks about a second car, maybe from another phone or site, is the same customer (found by
    // their customer record or email), and must not get a second first text.
    const email = String(lead.email ?? "").trim().toLowerCase();
    const [talked] = await sql`select 1 from sms_messages sm where sm.status not in ('discarded', 'failed') and (
        sm.phone = ${e164} ${key ? sql`or sm.customer_key = ${key}` : sql``}
        ${email ? sql`or sm.customer_key in (select key from customers where lower(email) = ${email})` : sql``}) limit 1`;
    if (paused || talked) {
      await done();
      out.skipped++;
      if (talked && key) await logActivity(key, "note", alsoAskedNote(lead.vehicle as string | null, lead.provider as string | null), null).catch(() => undefined);
      continue;
    }
    // One failed text is enough: a number that couldn't be reached is never tried again.
    const blocked = await textBlock(e164);
    if (blocked) {
      await done();
      out.skipped++;
      if (key) await logActivity(key, "note", `No text to this new lead: ${blocked.message}`, null).catch(() => undefined);
      continue;
    }
    // Claim this lead first, so two checks running at the same moment can't both text it. (Given back below if the AI fails.)
    const [claimed] = await sql`update leads set sms_handled = true where message_id = ${lead.message_id} and not sms_handled returning message_id`;
    if (!claimed) continue;
    const firstName = String(lead.name ?? "").trim().split(/\s+/)[0] || null;
    const system = `You write the first text to someone who just sent ${dealership.name}, a used car dealership in the Dallas area, an inquiry about a car. Write like a friendly salesperson texting:
- 1 to 2 short sentences, under 240 characters. No markdown, no lists, no emojis. Use their first name if you have it and name the car they asked about if you have it.
- Say you got their inquiry and ask one easy question (what they'd like to know, or when they could come see it). Don't claim to be a person: you write for the dealership team. Never start with "Great question", "Great news" or "Good news".
- Never make up prices, financing approvals or rates. For availability use the CARS ON OUR LOT list below; if they asked something you can't answer, say the team will confirm. Don't include the dealership name or an opt-out line, those are added automatically.
${DEPOSIT_RULES}
- Follow the dealership's instructions below. If the prompt says the dealership is CLOSED right now, don't suggest calling now. If they wrote in Spanish, reply in Spanish.
${OUTPUT_RULE}`;
    const stillForSale = await availabilityNote(lead.vehicle as string | null, { vin: lead.vin as string | null, stock: lead.stock as string | null, phone: info.phone });
    const prompt = `${dealershipFacts(info, training)}

${stillForSale ? `${stillForSale}\n` : ""}CUSTOMER: ${firstName ?? "name unknown"}. Came from: ${lead.provider ?? "a listing site"}. Car: ${lead.vehicle ?? "not given"}.
THEIR MESSAGE: ${String(lead.comments ?? "").slice(0, 600) || "(no message, just the inquiry)"}

Write the first text.`;
    let reply = "";
    let held: string | null = null;
    try {
      const g = guardReply(await askClaude({ system, prompt, maxTokens: 200 }), { dealerName: dealership.name });
      reply = g.text.slice(0, 400);
      held = riskyPromise(reply, String(lead.comments ?? "")) ?? (g.leaked ? "contained the AI's own notes, which were cut out" : null);
    } catch (error) {
      console.error("[autodash:sms] couldn't write a first text to a lead:", error instanceof Error ? error.message : error);
      await sql`update leads set sms_handled = false where message_id = ${lead.message_id}`.catch(() => undefined);
      break; // tried again on the next check; the lead isn't marked
    }
    await done();
    if (reply.length < 2) { out.skipped++; continue; }
    const [draft] = await sql`insert into sms_messages (customer_key, phone, direction, body, status, ai, error) values (${key}, ${e164}, 'out', ${reply}, 'draft', true, ${held ? `held: ${held}` : null}) returning id`;
    if (key) await logActivity(key, "text", held ? `AI wrote a first text, waiting for a person to check (${held})` : "AI wrote a first text to this new lead", null).catch(() => undefined);
    if (key && !held && autoText) await (await import("@/lib/pipeline/store")).autoNote(key, "note", `Texted them first: "${reply.slice(0, 90)}${reply.length > 90 ? "…" : ""}"`, "AI");
    if (autoText && !held) {
      const sent = await sendText({ customerKey: key, phone: e164, body: reply, sentBy: "AI (automatic)", ai: true, draftId: Number(draft.id), kind: "first" });
      trace("sms", `new-lead text ${sent.ok ? "sent" : `left as draft: ${sent.error}`}`);
      if (sent.ok) out.sent++; else out.drafted++;
    } else out.drafted++;
  }
  return { ...out, waiting: null };
}

// ---- after-purchase follow-ups ----
export async function getPurchaseFollowup(): Promise<{ on: boolean; days: number; message: string }> {
  const [on, days, message] = await Promise.all([getSetting("purchase_followup").catch(() => null), getSetting("purchase_followup_days").catch(() => null), getSetting("purchase_followup_message").catch(() => null)]);
  return { on: on !== "off", days: cleanDays(days), message: cleanFollowupMessage(message) };
}
export async function setPurchaseFollowup(on: boolean, days: number, message?: string) {
  await setSetting("purchase_followup", on ? "on" : "off");
  await setSetting("purchase_followup_days", String(cleanDays(days)));
  if (message !== undefined) await setSetting("purchase_followup_message", cleanFollowupMessage(message));
}

/** A few days after a customer is marked purchased, the AI texts them to ask how the car is doing. Each customer gets
 *  one. Goes out by itself if automatic texting is on (during AI hours), otherwise it waits as a draft for a person to
 *  send. Does nothing until Twilio is connected, so purchases made before texting works are caught up afterwards. */
export async function sendPurchaseFollowups({ max = 3 } = {}): Promise<{ drafted: number; sent: number; skipped: number; waiting: string | null }> {
  const none = { drafted: 0, sent: 0, skipped: 0 };
  if (!twilioConfigured()) return { ...none, waiting: "Twilio isn't connected yet." };
  if (!aiConfigured()) return { ...none, waiting: "The AI key isn't set up." };
  if (!(await aiHoursOpen())) return { ...none, waiting: "Outside AI hours." };
  if (quietHoursNow(new Date(), dealership.timeZone)) return { ...none, waiting: "Quiet hours: check-in texts go out from 8 AM to 9 PM." };
  if (!(await channelOn("text"))) return { ...none, waiting: "AI texts are switched off." };
  const settings = await getPurchaseFollowup();
  if (!settings.on) return { ...none, waiting: "Purchase follow-ups are switched off." };
  const sql = await readyDb();
  if (!sql) return { ...none, waiting: "The database isn't connected." };

  const rows = await sql`
    select * from customers
    where status = 'purchased' and purchased_at is not null and phone is not null
      and purchase_followup_at is null and not purchase_followup_off and not ai_paused
      and purchased_at <= now() - make_interval(days => ${settings.days})
      and purchased_at > now() - make_interval(days => ${settings.days + FOLLOWUP_WINDOW_DAYS})
    order by purchased_at asc limit ${max}`;
  if (!rows.length) return { ...none, waiting: null };

  const [info, training, autoText] = await Promise.all([getDealershipInfo(), getAiTraining(), getAutoText()]);
  const out = { ...none };
  for (const customer of rows) {
    const e164 = toE164(customer.phone);
    const claim = async (note: string) => {
      await sql`update customers set purchase_followup_at = now() where key = ${customer.key}`;
      await logActivity(customer.key, "text", note, null).catch(() => undefined);
    };
    if (!e164 || (await isOptedOut(e164))) {
      await claim(e164 ? "Purchase follow-up skipped: they replied STOP" : "Purchase follow-up skipped: no valid phone number");
      out.skipped++;
      continue;
    }
    if (await textBlock(e164)) {
      await claim("Purchase follow-up skipped: an earlier text to this number failed");
      out.skipped++;
      continue;
    }
    const firstName = String(customer.name ?? "").trim().split(/\s+/)[0] || null;
    const car = String(customer.purchased_vehicle ?? "").trim() || null;
    const boughtOn = new Date(customer.purchased_at).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: dealership.timeZone });
    // Staff wrote their own message under Automations: send it as written (with the name and car filled in), no AI.
    const custom = settings.message ? renderFollowupMessage(settings.message, { firstName, car, dealership: dealership.name }) : "";
    const reviewUrl = reviewLink(info.linkList, process.env.GOOGLE_REVIEW_URL);
    const system = `You text a customer who bought a car from ${dealership.name}, a used car dealership in the Dallas area, about a week ago. Write one friendly check-in text, the way a real salesperson would:
- Short: 1 to 3 sentences, under 320 characters. No lists, markdown or emojis.
- Ask how they're liking the car and whether everything is going well. Invite them to text or call if anything comes up.
- Then, in the same text, politely ask if they'd be willing to leave a quick Google review of their experience. ${reviewUrl ? `Include this review link exactly as written: ${reviewUrl}` : "You were not given a review link, so do not make up or include any link; just ask them to leave a Google review."}
- Use their first name if you have it. Name the car only if you were given it. Don't claim to be a person: you're writing for the dealership team.
- Never promise repairs, refunds, warranty coverage, prices or anything not in the facts. Don't try to sell anything. Keep the review ask gentle and brief.
- Follow the dealership's instructions below.
${OUTPUT_RULE}`;
    const prompt = `${dealershipFacts(info, training, { calendar: false })}

CUSTOMER: ${firstName ?? "name unknown"}. Bought: ${car ?? "a car (model not recorded)"} on ${boughtOn}.

Write the check-in text and review request.`;
    let reply = custom;
    try {
      if (!reply) {
        const g = guardReply(await askClaude({ system, prompt, maxTokens: 250 }), { dealerName: dealership.name });
        reply = g.leaked ? "" : g.text.slice(0, 500); // a check-in that needed cutting is written again on the next check
      }
    } catch (error) {
      console.error("[autodash:sms] couldn't write a purchase follow-up:", error instanceof Error ? error.message : error);
      break; // tried again on the next check; the customer isn't marked
    }
    if (reply.length < 2) { out.skipped++; continue; }
    const [draft] = await sql`insert into sms_messages (customer_key, phone, direction, body, status, ai) values (${customer.key}, ${e164}, 'out', ${reply}, 'draft', true) returning id`;
    await claim(custom ? "Purchase follow-up text queued (your own message)" : "AI wrote a purchase follow-up text");
    if (autoText) {
      const sent = await sendText({ customerKey: customer.key, phone: e164, body: reply, sentBy: "AI (automatic)", ai: true, draftId: Number(draft.id), kind: "purchase" });
      trace("sms", `purchase follow-up ${sent.ok ? "sent" : `left as draft: ${sent.error}`}`);
      if (sent.ok) await (await import("@/lib/pipeline/store")).autoNote(customer.key, "followed_up", "Texted to ask how the car is doing, and for a Google review", "AI");
      if (sent.ok) out.sent++; else out.drafted++;
    } else out.drafted++;
  }
  return { ...out, waiting: null };
}

export type PurchaseRow = { key: string; name: string | null; phone: string | null; vehicle: string | null; purchasedAt: number; state: FollowupState; dueOn: number | null; sentAt: number | null };
/** Recent purchases and where each one's follow-up text stands, for the Automations page. */
export async function listPurchases(days: number, limit = 30): Promise<PurchaseRow[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select key, name, phone, purchased_vehicle, last_vehicle, purchased_at, purchase_followup_at, purchase_followup_off from customers
    where status = 'purchased' and purchased_at is not null order by purchased_at desc limit ${limit}`;
  return rows.map((r) => {
    const { state, dueOn } = followupState({ status: "purchased", purchasedAt: new Date(r.purchased_at), followupAt: r.purchase_followup_at ? new Date(r.purchase_followup_at) : null,
      off: Boolean(r.purchase_followup_off), phone: r.phone ?? null }, days);
    return { key: r.key, name: r.name ?? null, phone: r.phone ?? null, vehicle: r.purchased_vehicle ?? r.last_vehicle ?? null, purchasedAt: new Date(r.purchased_at).getTime(), state, dueOn: dueOn ? dueOn.getTime() : null, sentAt: r.purchase_followup_at ? new Date(r.purchase_followup_at).getTime() : null };
  });
}


export type TextStats = { days: number; received: number; aiSent: number; staffSent: number; waiting: number; discarded: number; failed: number; optedOut: number };
export async function textStats(days = 30): Promise<TextStats> {
  const empty: TextStats = { days, received: 0, aiSent: 0, staffSent: 0, waiting: 0, discarded: 0, failed: 0, optedOut: 0 };
  const sql = await readyDb();
  if (!sql) return empty;
  const since = new Date(Date.now() - days * 86400_000);
  const [[c], [o]] = await Promise.all([
    sql`select count(*) filter (where direction = 'in')::int as received,
        count(*) filter (where direction = 'out' and ai and status in ('sent', 'delivered', 'queued'))::int as ai_sent,
        count(*) filter (where direction = 'out' and not ai and status in ('sent', 'delivered', 'queued'))::int as staff_sent,
        count(*) filter (where status = 'draft')::int as waiting, count(*) filter (where direction = 'out' and status = 'discarded')::int as discarded,
        count(*) filter (where direction = 'out' and status = 'failed')::int as failed from sms_messages where created_at >= ${since}`,
    sql`select count(*)::int as n from sms_optouts`.catch(() => [{ n: 0 }]),
  ]);
  return { days, received: c.received, aiSent: c.ai_sent, staffSent: c.staff_sent, waiting: c.waiting, discarded: c.discarded, failed: c.failed, optedOut: o.n };
}

export type AiTextRow = { id: number; customerKey: string | null; name: string | null; phone: string; body: string; status: TextMessage["status"]; error: string | null; at: number };
/** The texts the AI wrote, newest first, with what happened to each (sent, waiting, discarded, failed). */
export async function aiTextHistory(limit = 40): Promise<AiTextRow[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select m.*, c.name as customer_name from sms_messages m left join customers c on c.key = m.customer_key
    where m.ai and m.direction = 'out' order by coalesce(m.sent_at, m.created_at) desc limit ${limit}`;
  return rows.map((r) => ({ id: Number(r.id), customerKey: r.customer_key ?? null, name: r.customer_name ?? null, phone: r.phone, body: r.body, status: r.status, error: r.error ?? null,
    at: new Date(r.sent_at ?? r.created_at).getTime() }));
}
