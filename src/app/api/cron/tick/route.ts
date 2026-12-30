// The timer: cron-job.org calls this every 5 minutes, day and night, so AutoDash keeps working when nobody has it
// open. It pulls new lead emails into the database, then (during AI hours) has the AI write draft replies.
// Protected by CRON_SECRET: the caller must send it as ?key=... or "Authorization: Bearer ...".
import { timingSafeEqual } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { checkCustomerReplies, draftFollowups } from "@/lib/ai/followups";
import { draftNewReplies } from "@/lib/ai/replies";
import { setSetting } from "@/lib/db/data";
import { chargeDueBillsByCard, collectOpenBills, ensureInvoice, getBillingSettings, periodOf, previousPeriod, usageFor } from "@/lib/billing";
import { addUsageChargesToStripe, stripeBillingOn } from "@/lib/billing/stripe-sync";
import { periodLabel } from "@/lib/billing/types";
import { withGmail } from "@/lib/gmail";
import { recordGmailCheck } from "@/lib/gmail/health";
import { syncLeads } from "@/lib/leads/sync";
import { enrichInventory, inventoryHousekeeping, inDailyWindow, runDailyRead, seedInventoryOnce } from "@/lib/inventory/store";
import { syncReviews } from "@/lib/reviews/store";
import { catchUpTexts, sendPurchaseFollowups, textNewLeads } from "@/lib/sms";
import { sendCheckIns } from "@/lib/ai/checkins";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function allowed(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) return false;
  const given = req.nextUrl.searchParams.get("key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ ok: false, message: "Set CRON_SECRET in Vercel first." }, { status: 503 });
  if (!allowed(req)) return NextResponse.json({ ok: false, message: "Wrong or missing key." }, { status: 401 });
  const started = Date.now();
  const report: Record<string, unknown> = {};
  // Record that the timer ran the moment it starts, so one slow step can never make it look like the timer stopped.
  await setSetting("last_timer_run", String(started)).catch(() => undefined);
  // Each step gets only the time that's left; slow ones are skipped this run and done on the next (it runs every 5 minutes).
  const left = () => 52_000 - (Date.now() - started);
  const within = <T,>(ms: number, work: Promise<T>): Promise<T> =>
    Promise.race([work, new Promise<T>((_, no) => setTimeout(() => no(new Error("took too long, will retry next run")), Math.max(1_000, ms)))]);
  try {
    const sync = await within(24_000, withGmail((gmail) => syncLeads(gmail, { timeLimitMs: 20_000 }), undefined, "background"));
    // Remember whether Gmail works: a red bar on every page (and an email to the developer) if it doesn't.
    await recordGmailCheck(sync.status === "ok" ? { ok: true } : sync.status === "error" ? { ok: false, code: sync.code, message: sync.message } : { ok: false, code: "not_connected", message: "Gmail isn't connected, so lead emails aren't being read or answered. Open Settings and click Connect Gmail." });
    report.leads = sync.status === "ok" ? ("busy" in sync.data ? "already updating" : { added: sync.data.added ?? 0, total: sync.data.saved }) : sync.status === "error" ? sync.message : "Gmail isn't connected";
  } catch (error) {
    report.leads = `failed: ${error instanceof Error ? error.message : "unknown"}`;
    // Taking too long once is not a broken connection, so this does not change the saved Gmail state.
  }
  // The customer pipeline: new customers into New, sales into Purchased, "asked for a person" into Urgent follow-up.
  try {
    if (left() > 8_000) {
      const { syncPipeline } = await import("@/lib/pipeline/store");
      const moved = await syncPipeline();
      if (moved.added || moved.purchased || moved.urgent) report.pipeline = moved;
    }
  } catch (error) {
    report.pipeline = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  // Copy the website's inventory into the database. Runs after the timer has answered, so a slow website can't hold up
  // or break the rest of the timer. The result shows on the Inventory page.
  after(async () => {
    try { await syncReviews().catch(() => undefined); } catch { /* reviews can wait */ }
    // The website is read once a day, during the 7 pm hour (dealership time). The timer's other 5-minute runs leave it alone.
    try { await seedInventoryOnce().catch(() => undefined); await runDailyRead(); } catch (error) { console.error("[autodash:inventory] sync failed:", error instanceof Error ? error.message : error); }
    // In that same hour, a few cars per run get their VIN and photos from their own page (only if there's time left in this run).
    try { await inventoryHousekeeping(); } catch (error) { console.error("[autodash:inventory] housekeeping failed:", error instanceof Error ? error.message : error); }
    try { if (inDailyWindow()) await enrichInventory({ max: 3, deadline: started + 55_000 }); } catch (error) { console.error("[autodash:inventory] VIN/photo read failed:", error instanceof Error ? error.message : error); }
  });
  try {
    if (left() < 12_000) throw new Error("out of time this run, will continue next run");
    // Customers who wrote back by email (answered in the same thread).
    const replies = await within(Math.min(12_000, left()), withGmail((gmail) => checkCustomerReplies(gmail), undefined, "background"));
    report.customerReplies = replies.status === "ok" ? replies.data : replies.status === "error" ? replies.message : "Gmail isn't connected";
    if (left() > 10_000) report.followups = await within(left() - 4_000, draftFollowups({ max: 3 }));
  } catch (error) {
    report.customerReplies = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  try {
    report.ai = left() > 10_000 ? await within(left() - 4_000, draftNewReplies({ max: 4 })) : "skipped (out of time, next run)";
  } catch (error) {
    report.ai = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  // Texts that arrived while the AI was off (customers waiting on us come before anything we start).
  try {
    report.textCatchUp = left() > 9_000 ? await within(left() - 3_000, catchUpTexts({ max: 2 })) : "skipped (out of time, next run)";
  } catch (error) {
    report.textCatchUp = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  try {
    report.newLeadTexts = left() > 8_000 ? await within(left() - 3_000, textNewLeads({ max: 3 })) : "skipped (out of time, next run)";
  } catch (error) {
    report.newLeadTexts = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  try {
    report.purchaseFollowups = left() > 8_000 ? await within(left() - 3_000, sendPurchaseFollowups({ max: 3 })) : "skipped (out of time, next run)";
  } catch (error) {
    report.purchaseFollowups = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  // People who went quiet: at most one follow-up each.
  try {
    report.checkIns = left() > 12_000 ? await within(left() - 5_000, sendCheckIns({ max: 2 })) : "skipped (out of time, next run)";
  } catch (error) {
    report.checkIns = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  // Financing autopay: from 9 AM Texas time, charges the saved cards for payments due (does nothing before then).
  try {
    const { runAutopay } = await import("@/lib/bhph/autopay-store");
    const a = left() > 8_000 ? await runAutopay() : null;
    if (a && (a.paid || a.failed || a.urgent)) report.financingAutopay = `paid ${a.paid}, failed tries ${a.failed}, urgent ${a.urgent}`;
  } catch (error) {
    report.financingAutopay = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  try {
    if (left() < 6_000) throw new Error("out of time this run, will continue next run");
    if (stripeBillingOn()) {
      // Billing lives in Stripe. AutoDash only adds last month's extra-usage charges to the customer there (once a month).
      // A price change scheduled on the Billing page goes into Stripe on its day.
      try {
        const { applyScheduledPrice } = await import("@/lib/billing/stripe-sync");
        const { dayKey } = await import("@/lib/utils/time");
        const { dealership } = await import("@/lib/dealership");
        const changed = await applyScheduledPrice(dayKey(Date.now(), dealership.timeZone));
        if (changed) report.price = changed;
      } catch (error) { report.price = `failed (will retry next run): ${error instanceof Error ? error.message : "unknown"}`; }
      const prev = previousPeriod(periodOf());
      report.billing = `Stripe: ${await addUsageChargesToStripe(prev, await usageFor(prev), await getBillingSettings(), periodLabel(prev))}`;
    } else {
      const bill = await ensureInvoice(undefined, { onlyIfStarted: true });
      // With a bank account connected, new bills are scheduled for collection on their due date.
      const collecting = bill ? await collectOpenBills() : 0;
      // With card autopay on, bills are charged on their due date.
      const charged = bill ? await chargeDueBillsByCard() : 0;
      if (charged) report.autopay = `charged ${charged}`;
      report.billing = bill ? `${bill.number} ${bill.status}${collecting ? ", bank collection started" : ""}` : "not started (the developer creates the first bill)";
    }
  } catch (error) {
    report.billing = `failed: ${error instanceof Error ? error.message : "unknown"}`;
  }
  await setSetting("last_timer_run", String(Date.now())).catch(() => undefined);
  await setSetting("last_timer_report", JSON.stringify({ at: Date.now(), leads: report.leads ?? null, ai: report.ai ?? null })).catch(() => undefined);
  console.log("[autodash:cron]", JSON.stringify(report));
  return NextResponse.json({ ok: true, ms: Date.now() - started, ...report });
}
