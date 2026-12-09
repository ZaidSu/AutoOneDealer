// When a customer goes quiet (never answered our first message, or the conversation just stopped), the AI checks back at most
// TWICE, ever, then leaves them alone. It stays out whenever a person should handle it: the team already wrote or called,
// they asked for a person, booked a visit, bought, said no, replied STOP or unsubscribe, or are waiting on us.
import { askClaude, aiConfigured } from "@/lib/ai/claude";
import { dealershipFacts } from "@/lib/ai/facts";
import { cleanFollowupDays, DEFAULT_FIRST_DAYS, DEFAULT_SECOND_DAYS, followupDue, LATE_DAYS, MAX_FOLLOW_UPS, saidNo } from "@/lib/ai/followup-plan";
import { quietHoursNow } from "@/lib/ai/hours";
import { isOfferUp, OFFERUP_TEXT_RULES, textify } from "@/lib/ai/offerup-style";
import { guardReply, OUTPUT_RULE } from "@/lib/ai/reply-guard";
import { getAutoSend, NOT_A_CUSTOMER, sendReply } from "@/lib/ai/replies";
import { aiHoursOpen } from "@/lib/ai/schedule";
import { getAiTraining, getDealershipInfo } from "@/lib/ai/settings";
import { CONVERSATION_RULES, DEPOSIT_RULES, riskyPromise } from "@/lib/ai/status-rules";
import { channelOn } from "@/lib/ai/switches";
import { canSendFrom } from "@/lib/auth/google";
import { logActivity } from "@/lib/crm/queries";
import { readyDb, trace } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/db/data";
import { aiStartDate, dealership } from "@/lib/dealership";
import { mapLimit, withGmail, type FullMessage } from "@/lib/gmail";
import { loadGmailConnection } from "@/lib/gmail/connection";
import { newPartOnly } from "@/lib/gmail/email";
import { availabilityNote } from "@/lib/inventory";
import { getAutoText, isOptedOut, sendText, textBlock } from "@/lib/sms";
import { toE164, twilioConfigured } from "@/lib/sms/twilio";

export type CheckInSettings = { on: boolean; firstDays: number; secondDays: number };

export async function getCheckInSettings(): Promise<CheckInSettings> {
  const [on, first, second] = await Promise.all(["ai_followups", "ai_followups_first_days", "ai_followups_second_days"].map((k) => getSetting(k).catch(() => null)));
  return { on: on !== "off", firstDays: cleanFollowupDays(first, DEFAULT_FIRST_DAYS), secondDays: cleanFollowupDays(second, DEFAULT_SECOND_DAYS) };
}

export async function saveCheckInSettings(input: CheckInSettings) {
  const before = await getCheckInSettings();
  await setSetting("ai_followups", input.on ? "on" : "off");
  await setSetting("ai_followups_first_days", String(cleanFollowupDays(input.firstDays, DEFAULT_FIRST_DAYS)));
  await setSetting("ai_followups_second_days", String(cleanFollowupDays(input.secondDays, DEFAULT_SECOND_DAYS)));
  // Turning follow-ups back on starts fresh: people who went quiet while they were off aren't all messaged at once.
  if (input.on && !before.on) await setSetting("ai_followups_since", new Date(Date.now() - 2 * 86400_000).toISOString());
}

/** The first time follow-ups run, only conversations from the last 2 days are picked up: old customers are never blasted. */
async function followingSince(): Promise<number> {
  const saved = Date.parse((await getSetting("ai_followups_since").catch(() => null)) ?? "");
  if (Number.isFinite(saved)) return Math.max(saved, aiStartDate().getTime());
  const start = new Date(Date.now() - 2 * 86400_000);
  await setSetting("ai_followups_since", start.toISOString());
  return Math.max(start.getTime(), aiStartDate().getTime());
}

const emailOf = (from: string) => (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();
const time = (v: unknown) => (v ? new Date(v as string).getTime() : null);
const latest = (...v: (number | null)[]) => v.reduce<number | null>((a, b) => (b !== null && (a === null || b > a) ? b : a), null);

export async function sendCheckIns({ max = 3 } = {}): Promise<{ drafted: number; sent: number; skipped: number; waiting: string | null }> {
  const none = { drafted: 0, sent: 0, skipped: 0 };
  if (!aiConfigured()) return { ...none, waiting: "The AI key isn't set up." };
  const settings = await getCheckInSettings();
  if (!settings.on) return { ...none, waiting: "Follow-ups are switched off." };
  if (!(await aiHoursOpen())) return { ...none, waiting: "Outside AI hours." };
  if (quietHoursNow(new Date(), dealership.timeZone)) return { ...none, waiting: "Quiet hours: follow-ups go out from 8 AM to 9 PM." };
  const [textOn, emailOn] = await Promise.all([channelOn("text").then((on) => on && twilioConfigured()), channelOn("email")]);
  if (!textOn && !emailOn) return { ...none, waiting: "AI texts and emails are both switched off." };
  const sql = await readyDb();
  if (!sql) return { ...none, waiting: "The database isn't connected." };

  const since = await followingSince();
  const soonest = Math.min(settings.firstDays, settings.secondDays);
  const oldest = Math.max(since, Date.now() - (Math.max(settings.firstDays, settings.secondDays) + LATE_DAYS) * 86400_000);
  // Everyone we last wrote to a while ago, minus everyone the AI must leave to the team (or alone).
  const candidates = await sql`
    with wrote as (
      select customer_key as key, coalesce(sent_at, created_at) as at from sms_messages
        where direction = 'out' and status in ('sent', 'delivered', 'queued') and customer_key is not null and coalesce(sent_at, created_at) >= ${new Date(oldest)}
      union all
      select customer_key, sent_at from ai_replies where status = 'sent' and customer_key is not null and sent_at >= ${new Date(oldest)}
    ), last as (select key, max(at) as at from wrote group by key)
    select c.key, c.name, c.phone, c.email, c.last_vehicle, c.email_optout,
      (select max(coalesce(s.sent_at, s.created_at)) from sms_messages s where s.customer_key = c.key and s.direction = 'out' and s.status in ('sent', 'delivered', 'queued')) as text_out,
      (select max(s.created_at) from sms_messages s where s.customer_key = c.key and s.direction = 'in') as text_in,
      (select max(a.sent_at) from ai_replies a where a.customer_key = c.key and a.status = 'sent') as email_out,
      (select max(r.received_at) from customer_replies r where r.customer_key = c.key) as email_in,
      array(select f.at from ai_followups f where f.customer_key = c.key and f.n > 0 order by f.n) as done
    from last l join customers c on c.key = l.key
    where l.at <= now() - make_interval(days => ${soonest})
      and c.purchased_at is null and coalesce(c.status, '') not in ('purchased', 'lost') and not c.ai_paused and c.co_buyer_of is null
      and c.rep_requested_at is null and c.follow_up_at is null
      and not exists (select 1 from ai_followups f where f.customer_key = c.key and f.n = 0)
      and (select count(*) from ai_followups f where f.customer_key = c.key and f.n > 0) < ${MAX_FOLLOW_UPS}
      and not exists (select 1 from pipeline p where p.customer_key = c.key and p.stage in ('urgent', 'appointment', 'purchased', 'dead'))
      and not exists (select 1 from appointments ap where ap.customer_key = c.key)
      -- the team has taken over: they wrote the text themselves, logged a call or a note, or marked "followed up"
      and not exists (select 1 from sms_messages s where s.customer_key = c.key and s.direction = 'out' and not s.ai and s.status <> 'discarded')
      and not exists (select 1 from activities t where t.customer_key = c.key and t.staff is not null and t.staff !~* '^(AI|AutoDash)'
        -- (clicking Send on an AI draft logs "AI text…" / "AI email…", which doesn't count as taking over)
        and (t.kind in ('call', 'visit', 'voicemail', 'note', 'status', 'appointment') or (t.kind in ('text', 'email') and t.body not like 'AI %')))
      and not exists (select 1 from pipeline_events e where e.customer_key = c.key and e.kind = 'followed_up' and e.by_name !~* '^(AI|AutoDash)'
        and e.reason not like 'Texted:%' and e.reason not like 'Sent an email:%')
      -- something is already waiting for a person to check
      and not exists (select 1 from sms_messages d where d.customer_key = c.key and d.status in ('draft', 'sending'))
      and not exists (select 1 from ai_replies d where d.customer_key = c.key and d.status in ('draft', 'sending'))
      -- CarCode shoppers are answered inside CarCode
      and not exists (select 1 from leads x where x.customer_key = c.key and not x.ignored and (x.type ilike '%carcode%' or x.view_url ilike '%carcode%'))
    order by l.at asc limit 100`;

  const out = { ...none };
  if (!candidates.length) return { ...out, waiting: null };
  const [info, training, autoText, autoSend, connection] = await Promise.all([getDealershipInfo(), getAiTraining(), getAutoText(), getAutoSend(), loadGmailConnection(undefined)]);
  let handled = 0;

  for (const c of candidates) {
    if (handled >= max) break;
    const done = ((c.done as unknown[]) ?? []).map((v) => time(v)!);
    const textOut = time(c.text_out), textIn = time(c.text_in), emailOut = time(c.email_out), emailIn = time(c.email_in);
    const lastOutAt = latest(textOut, emailOut);
    const n = followupDue({ lastOutAt, lastInAt: latest(textIn, emailIn), done, since, now: Date.now(), firstDays: settings.firstDays, secondDays: settings.secondDays });
    if (!n) continue;

    const key = c.key as string;
    const leaveAlone = async (why: string) => {
      await sql`insert into ai_followups (customer_key, n, note) values (${key}, 0, ${why}) on conflict do nothing`;
      await logActivity(key, "note", `No more AI follow-ups: ${why}`, null).catch(() => undefined);
      out.skipped++;
    };

    const email = String(c.email ?? "").trim().toLowerCase();
    const texts = await sql`select direction, body, status from sms_messages where customer_key = ${key} and status in ('received', 'sent', 'delivered', 'queued') order by coalesce(sent_at, created_at) desc limit 20`;
    const mails = await sql`select body from customer_replies where customer_key = ${key} order by received_at desc limit 10`;
    if ([...texts.filter((m) => m.direction === "in"), ...mails].some((m) => saidNo(m.body as string))) { await leaveAlone("they said they aren't interested."); continue; }

    // Which way to reach them: where the conversation was last, as long as that way still works.
    const e164 = toE164(c.phone as string | null);
    const canText = Boolean(textOn && textOut && e164 && !(await isOptedOut(e164)) && !(await textBlock(e164)));
    const canEmail = Boolean(emailOn && emailOut && email && !c.email_optout && !NOT_A_CUSTOMER.test(email) && canSendFrom(connection));
    const channel = canText && (!canEmail || latest(textOut, textIn)! >= (latest(emailOut, emailIn) ?? 0) - 86400_000) ? "text" : canEmail ? "email" : null;
    if (!channel) continue;

    // The email history shows what the database can't: the team writing from Gmail, an answer not picked up yet, a bounce.
    let history: FullMessage[] = [];
    if (email && connection) {
      const read = await withGmail(async (g) => {
        const bounced = (await g.listIds(`from:mailer-daemon "${email}" newer_than:30d`, 1)).length > 0;
        const ids = await g.listIds(`(from:${email} OR to:${email}) after:${Math.floor(aiStartDate().getTime() / 1000) - 7 * 86400}`, 12);
        return { bounced, messages: (await mapLimit(ids, 4, (id) => g.full(id))).sort((a, b) => a.receivedAt - b.receivedAt) };
      }, connection, "background");
      if (read.status !== "ok") continue; // can't check, so don't send; tried again on the next run
      history = read.data.messages;
      if (read.data.bounced && channel === "email") { await leaveAlone("their email bounced."); continue; }
      const ours = new Set((await sql`select gmail_id from ai_replies where lower(to_email) = ${email} and gmail_id is not null`).map((r) => r.gmail_id as string));
      const firstOurs = history.find((m) => ours.has(m.id))?.receivedAt;
      const theirs = history.filter((m) => emailOf(m.from) === email);
      if (theirs.some((m) => saidNo(newPartOnly(m.text || m.snippet)))) { await leaveAlone("they said they aren't interested."); continue; }
      if (firstOurs && history.some((m) => m.receivedAt > firstOurs && emailOf(m.from) === connection.mailbox.toLowerCase() && !ours.has(m.id))) { await leaveAlone("your team emailed them."); continue; }
      if (theirs.some((m) => m.receivedAt > (lastOutAt ?? 0))) continue; // they wrote; that gets answered first
    }

    // Claim this follow-up first, so two timer runs can never send it twice.
    const claimed = await sql`insert into ai_followups (customer_key, n, channel) values (${key}, ${n}, ${channel}) on conflict do nothing returning n`;
    if (!claimed.length) continue;
    handled++;
    const release = () => sql`delete from ai_followups where customer_key = ${key} and n = ${n}`;

    try {
      const offerUp = channel === "email" && isOfferUp(null, email);
      const lines = [
        ...history.map((m) => ({ at: m.receivedAt, line: `${emailOf(m.from) === email ? "Customer" : "Dealership"} (email): ${newPartOnly(m.text || m.snippet).slice(0, 700)}` })),
        ...(await sql`select direction, body, coalesce(sent_at, created_at) as at from sms_messages where customer_key = ${key} and status in ('received', 'sent', 'delivered', 'queued') order by coalesce(sent_at, created_at) desc limit 20`)
          .map((m) => ({ at: time(m.at)!, line: `${m.direction === "in" ? "Customer" : "Dealership"} (text): ${m.body}` })),
      ].sort((a, b) => a.at - b.at).map((l) => `[${new Date(l.at).toLocaleString("en-US", { timeZone: dealership.timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}] ${l.line}`);
      const kind = channel === "text" ? "text message: 1 to 2 short sentences, under 240 characters, no emojis"
        : offerUp ? `chat message inside OfferUp.\n${OFFERUP_TEXT_RULES}` : `email: plain text, 30 to 80 words, signed "The team at ${dealership.name}"`;
      const system = `You write for ${dealership.name}, a used car dealership in the Dallas area. The customer has gone quiet since our last message. Write one short, friendly follow-up as a ${kind}.
- This is follow-up ${n} of ${MAX_FOLLOW_UPS}. ${n === MAX_FOLLOW_UPS ? "It is the LAST one: be warm, say we're here whenever they're ready, and don't ask them to hurry. Don't say it is the last message." : "Pick up where the conversation stopped and ask one easy question."}
- Don't repeat our earlier message, don't guilt them ("I haven't heard from you"), no pressure, no new promises, no discounts. Name the car they asked about if you know it, and if it is no longer on the lot, say so and offer to show similar ones.
- If they told us when they would come or get back to us and that time has not passed yet, or the conversation clearly ended, or they are upset, answer NO_REPLY.
- Write in the language the customer used.
${DEPOSIT_RULES}
${CONVERSATION_RULES}
${OUTPUT_RULE}`;
      const car = await availabilityNote(c.last_vehicle as string | null, { phone: info.phone });
      const firstName = String(c.name ?? "").trim().split(/\s+/)[0] || null;
      const prompt = `${dealershipFacts(info, training)}

${car ? `${car}\n\n` : ""}CUSTOMER: ${firstName ?? "name unknown"}${c.last_vehicle ? `, asked about ${c.last_vehicle}` : ""}

CONVERSATION SO FAR (oldest first):
${lines.join("\n") || "(only our first message)"}

Write the follow-up now.`;
      const guarded = guardReply(await askClaude({ system, prompt, maxTokens: 300 }), { dealerName: channel === "text" || offerUp ? dealership.name : undefined });
      const body = (offerUp ? textify(guarded.text) : guarded.text).slice(0, channel === "text" ? 400 : 2000);
      if (guarded.noReply || body.length < 8) {
        await release();
        await leaveAlone("the conversation was already wrapped up.");
        continue;
      }
      const lastSaid = String(texts.find((m) => m.direction === "in")?.body ?? mails[0]?.body ?? "");
      const held = riskyPromise(body, lastSaid) ?? (guarded.leaked ? "contained the AI's own notes, which were cut out" : null);
      let sent = false;
      if (channel === "text") {
        const [draft] = await sql`insert into sms_messages (customer_key, phone, direction, body, status, ai, error) values (${key}, ${e164}, 'out', ${body}, 'draft', true, ${held ? `held: ${held}` : null}) returning id`;
        if (!held && autoText) sent = (await sendText({ customerKey: key, phone: e164!, body, sentBy: "AI (automatic)", ai: true, draftId: Number(draft.id) })).ok;
      } else {
        const last = [...history].reverse().find((m) => emailOf(m.from) !== email);
        const subject = last ? (/^re:/i.test(last.subject) ? last.subject : `Re: ${last.subject}`) : `Your inquiry at ${dealership.name}`;
        const [row] = await sql`insert into ai_replies ${sql({
          lead_id: `followup:${key}:${n}`, kind: "followup", customer_key: key, customer_name: c.name, to_email: email, vehicle: c.last_vehicle,
          provider: "Follow-up", customer_message: lastSaid.slice(0, 4000), subject: subject.slice(0, 150), body, status: "draft",
          error: held ? `Waiting for a person to check: ${held}` : null, lead_received_at: new Date(lastOutAt!),
          thread_id: last?.threadId ?? null, in_reply_to: last?.messageIdHeader ?? null, references_header: last?.referencesHeader ?? null,
        })} on conflict (lead_id) do nothing returning id`;
        if (row && !held && autoSend) sent = (await sendReply(Number(row.id), { subject, body }, "AI (automatic)")).ok;
      }
      const what = `Follow-up ${n} of ${MAX_FOLLOW_UPS} by ${channel}${sent ? "" : " is waiting for someone to check and send"}`;
      await logActivity(key, channel, `${what}: ${body.slice(0, 160)}`, null).catch(() => undefined);
      await (await import("@/lib/pipeline/store")).autoNote(key, "note", `${what}${n === MAX_FOLLOW_UPS ? ". The AI won't follow up again" : ""}`, "AI");
      if (sent) out.sent++; else out.drafted++;
    } catch (error) {
      await release().catch(() => undefined);
      console.error("[autodash:ai] couldn't write a follow-up:", error instanceof Error ? error.message : error);
      break; // tried again on the next run
    }
  }
  trace("ai", `follow-ups: ${out.sent} sent, ${out.drafted} waiting, ${out.skipped} left alone`);
  return { ...out, waiting: null };
}
