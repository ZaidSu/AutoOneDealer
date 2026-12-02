// Reads lender funding emails from the dealership's Gmail into the Deals board. Runs on the 5-minute timer.
// One cheap search each run (ids only); each email is opened once (remembered in deal_emails), a few per run, oldest first,
// so a newer email always lands after an older one about the same deal.
import type { GmailClient } from "@/lib/gmail";
import { readyDb } from "@/lib/db";
import { FUNDING_QUERY, parseFundingEmail } from "./funding-email";
import { applyFundingEmail, seenFundingEmails } from "./store";

export async function syncFundingEmails(gmail: GmailClient, { max = 6, deadline }: { max?: number; deadline?: number } = {}) {
  const page = await gmail.listPage(`${FUNDING_QUERY} newer_than:60d`, 100);
  const seen = await seenFundingEmails(page.ids);
  const todo = page.ids.filter((id) => !seen.has(id)).reverse().slice(0, max); // Gmail lists newest first
  let funded = 0, hold = 0, added = 0, skipped = 0;
  for (const id of todo) {
    if (deadline && Date.now() > deadline) break;
    const m = await gmail.full(id);
    const f = parseFundingEmail({ from: m.from, subject: m.subject, text: m.text, html: m.html });
    if (!f) {
      skipped++;
      // Remember it anyway, so an email that isn't a funding notice isn't opened again every 5 minutes.
      const sql = await readyDb();
      if (sql) await sql`insert into deal_emails (message_id, kind, received_at) values (${id}, 'skipped', ${new Date(m.receivedAt)}) on conflict do nothing`;
      continue;
    }
    const r = await applyFundingEmail(f, id, m.receivedAt);
    if (!r) continue;
    if (r.created) added++;
    if (f.status === "funded") funded++; else hold++;
  }
  return { checked: todo.length, funded, hold, added, skipped, waiting: Math.max(0, page.ids.length - seen.size - todo.length) };
}
