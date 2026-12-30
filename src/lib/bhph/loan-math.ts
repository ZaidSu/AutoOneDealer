// Buy Here Pay Here: the money rules, with no database and no framework so every rule can be tested.
// Money is whole cents. "Late" is worked out here each time from the payments; it is never stored.
// Dates are plain "YYYY-MM-DD" days. "Today" is the day in Garland, Texas.

export type Freq = "weekly" | "biweekly" | "semimonthly" | "monthly";
export const FREQUENCIES: { value: Freq; label: string }[] = [
  { value: "weekly", label: "Every week" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "semimonthly", label: "Twice a month" },
  { value: "monthly", label: "Once a month" },
];

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** Due date number n (0 is the first). Always counted from the first date, never from the previous one. */
export function dueDate(first: string, freq: Freq, n: number, days: [number, number] = [1, 15]): string {
  const d = utc(first);
  if (freq === "weekly" || freq === "biweekly") {
    d.setUTCDate(d.getUTCDate() + n * (freq === "weekly" ? 7 : 14));
    return iso(d);
  }
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  if (freq === "monthly") {
    // Due on the 31st means the last day of shorter months, then the 31st again.
    const t = new Date(Date.UTC(y, m + n, 1));
    t.setUTCDate(Math.min(d.getUTCDate(), lastDay(t.getUTCFullYear(), t.getUTCMonth())));
    return iso(t);
  }
  // Twice a month: two chosen days, for example the 1st and the 15th.
  const startsOnSecond = d.getUTCDate() !== days[0];
  const k = n + (startsOnSecond ? 1 : 0);
  const t = new Date(Date.UTC(y, m + Math.floor(k / 2), 1));
  t.setUTCDate(Math.min(days[k % 2], lastDay(t.getUTCFullYear(), t.getUTCMonth())));
  return iso(t);
}

/** Today's date in Garland, Texas. A UTC clock would mark people late the evening before. */
export function todayInTexas(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export type LoanTerms = {
  /** What was owed on the day the loan was added, plus any adjustments (they go up or down). */
  startingCents: number;
  paymentCents: number;
  firstDue: string;
  freq: Freq;
  semimonthlyDays?: [number, number];
  behindAtStartCents?: number;
  behindSince?: string | null;
};

export type LoanStatus = {
  leftCents: number;
  lateCents: number;
  daysLate: number;
  next: { due: string; cents: number } | null;
};

const MAX_DUE_DATES = 20_000; // a safety stop; no real loan comes near this

/**
 * Where a loan stands. `paidCents` is the total of payments that are not voided.
 * Payments cover the oldest amount owed first. A payment due today is not late.
 */
export function loanStatus(l: LoanTerms, paidCents: number, today: string): LoanStatus {
  if (!(l.paymentCents > 0)) throw new Error("payment must be over zero");
  const owed: { due: string; cents: number }[] = [];
  let left = Math.max(0, l.startingCents);
  const add = (due: string, cents: number) => {
    const c = Math.min(cents, left);
    if (c > 0) owed.push({ due, cents: c });
    left -= c;
  };
  if (l.behindAtStartCents) {
    if (!l.behindSince) throw new Error("behindSince is required");
    add(l.behindSince, l.behindAtStartCents);
  }
  for (let n = 0; left > 0 && n < MAX_DUE_DATES; n++) add(dueDate(l.firstDue, l.freq, n, l.semimonthlyDays), l.paymentCents);

  let credit = Math.max(0, paidCents);
  let lateCents = 0;
  let oldestLate: string | null = null;
  let next: { due: string; cents: number } | null = null;
  for (const o of owed) {
    const covered = Math.min(credit, o.cents);
    credit -= covered;
    const short = o.cents - covered;
    if (short === 0) continue;
    if (o.due < today) {
      lateCents += short;
      oldestLate ??= o.due;
    } else {
      next = { due: o.due, cents: short };
      break;
    }
  }
  const daysLate = oldestLate ? Math.round((+utc(today) - +utc(oldestLate)) / 86_400_000) : 0;
  return { leftCents: Math.max(0, l.startingCents - paidCents), lateCents, daysLate, next };
}

export type Tone = "good" | "soon" | "late" | "paid" | "hold" | "closed";

/** The word shown with the color. Color never stands alone. */
export function statusWord(
  loanState: string,
  s: LoanStatus,
  today: string,
): { word: string; tone: Tone } {
  if (loanState === "paid_off") return { word: "Paid off", tone: "paid" };
  if (loanState === "on_hold") return { word: "On hold", tone: "hold" };
  if (loanState === "repossessed") return { word: "Repossessed", tone: "closed" };
  if (loanState === "closed") return { word: "Closed", tone: "closed" };
  if (s.leftCents === 0) return { word: "Paid off, title not released", tone: "paid" };
  if (s.daysLate > 0) return { word: `${s.daysLate} ${s.daysLate === 1 ? "day" : "days"} late`, tone: "late" };
  if (s.next) {
    const days = Math.round((+utc(s.next.due) - +utc(today)) / 86_400_000);
    if (days <= 3) return { word: "Due soon", tone: "soon" };
  }
  return { word: "On time", tone: "good" };
}

export type ScheduleRow = { due: string; cents: number; paidCents: number; state: "paid" | "part" | "late" | "due" | "upcoming" };

/** Every payment still on the plan (and the ones already covered), with how much of each is paid. For the Schedule tab. */
export function scheduleRows(l: LoanTerms, paidCents: number, today: string, limit = 60): ScheduleRow[] {
  if (!(l.paymentCents > 0)) return [];
  const owed: { due: string; cents: number }[] = [];
  let left = Math.max(0, l.startingCents);
  const add = (due: string, cents: number) => {
    const c = Math.min(cents, left);
    if (c > 0) owed.push({ due, cents: c });
    left -= c;
  };
  if (l.behindAtStartCents && l.behindSince) add(l.behindSince, l.behindAtStartCents);
  for (let n = 0; left > 0 && n < MAX_DUE_DATES; n++) add(dueDate(l.firstDue, l.freq, n, l.semimonthlyDays), l.paymentCents);
  let credit = Math.max(0, paidCents);
  return owed.slice(0, limit).map((o) => {
    const covered = Math.min(credit, o.cents);
    credit -= covered;
    const state: ScheduleRow["state"] = covered === o.cents ? "paid" : o.due < today ? "late" : o.due === today ? "due" : covered > 0 ? "part" : "upcoming";
    return { due: o.due, cents: o.cents, paidCents: covered, state: covered > 0 && covered < o.cents && o.due < today ? "late" : state };
  });
}

/** The first N due dates, so a wrong first date is easy to spot before saving. */
export function previewDueDates(first: string, freq: Freq, days: [number, number] | undefined, count = 5): string[] {
  return Array.from({ length: count }, (_, n) => dueDate(first, freq, n, days));
}
