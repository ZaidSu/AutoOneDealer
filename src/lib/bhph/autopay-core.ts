// Autopay rules, with no database or network so every rule can be tested. Relative imports only.
import type { LoanStatus } from "./loan-math.ts";

export const AUTOPAY_HOUR = 9; // Texas time, on the due date
export const CONSENT_VERSION = "2026-12-30";

/** What autopay collects now: everything past due, plus the payment due today. */
export function owedNowCents(m: Pick<LoanStatus, "lateCents" | "next" | "leftCents">, today: string): number {
  const dueToday = m.next && m.next.due === today ? m.next.cents : 0;
  return Math.min(m.lateCents + dueToday, m.leftCents);
}

/**
 * Which day of trying this is, counted from the oldest unpaid due date: 0 = the due date, 1 = the next day.
 * Anything else (not due yet, or already more than a day behind) is not for autopay to touch.
 */
export function autopayDay(m: Pick<LoanStatus, "lateCents" | "daysLate" | "next">, today: string): { dayNo: 0 | 1; dueOn: string } | null {
  const n = m.lateCents > 0 ? m.daysLate : m.next?.due === today ? 0 : -1;
  if (n !== 0 && n !== 1) return null;
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return { dayNo: n, dueOn: d.toISOString().slice(0, 10) };
}

/** Texas hour (0-23) of an instant. */
export function texasHour(now: Date): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", hourCycle: "h23" }).format(now));
}

export type Slot = "main" | "backup";
export type AttemptState = "trying" | "pending" | "ok" | "failed" | "review";

/**
 * Given what already happened today, the next card to try: main first, then the backup (if there is one).
 * "wait" means something is still in progress or already worked; "none" means every card failed today.
 */
export function nextSlot(hasBackup: boolean, done: Partial<Record<Slot, AttemptState>>): Slot | "wait" | "none" {
  for (const slot of (hasBackup ? ["main", "backup"] : ["main"]) as Slot[]) {
    const s = done[slot];
    if (!s) return slot;
    if (s !== "failed") return "wait";
  }
  return "none";
}

export function consentText(o: { paymentCents: number; feeCents: number; label: string }): string {
  const money = (c: number) => `$${(c / 100).toFixed(2)}`;
  return `I authorize Auto One Motors to charge ${o.label} for each payment on this account at 9:00 AM Central on the due date (${money(o.paymentCents)} per payment, plus any amount past due)${o.feeCents ? `, plus a card processing fee of about ${money(o.feeCents)} per payment` : ""}. If it fails I allow one more try the next day, using my backup card if I added one. I can turn autopay off any time. I can also pay with no fee by Zelle, Cash App, cash or check.`;
}

export function bankConsentText(o: { paymentCents: number; label: string }): string {
  const money = (c: number) => `$${(c / 100).toFixed(2)}`;
  return `I authorize Auto One Motors to take each payment on this account from ${o.label} by bank transfer (ACH) on the due date (${money(o.paymentCents)} per payment, plus any amount past due). There is no fee for paying by bank. A bank payment can take 2 to 3 business days to finish. If it fails I allow one more try the next day, using my backup if I added one. I can turn autopay off any time.`;
}
