// Numbers for the Financing Overview. Pure functions: real loans and payments in, chart-ready numbers out.
import { scheduleRows, type LoanTerms } from "./loan-math.ts";

export type PortfolioLoan = { state: string; daysLate: number; tone: string };
export type PortfolioSlice = { id: "current" | "soon" | "late" | "hold"; label: string; count: number };

/** How many open accounts are current, due soon, past due, or on hold. Paid off and closed loans are not part of it. */
export function portfolio(loans: PortfolioLoan[]): PortfolioSlice[] {
  const s = { current: 0, soon: 0, late: 0, hold: 0 };
  for (const l of loans) {
    if (l.state === "on_hold") s.hold++;
    else if (l.state !== "active") continue;
    else if (l.daysLate > 0) s.late++;
    else if (l.tone === "soon") s.soon++;
    else s.current++;
  }
  return [
    { id: "current", label: "Current", count: s.current },
    { id: "soon", label: "Due soon", count: s.soon },
    { id: "late", label: "Past due", count: s.late },
    { id: "hold", label: "On hold", count: s.hold },
  ];
}

export const addDays = (day: string, n: number) => new Date(+new Date(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** What was scheduled to come in on each day, from every open loan's payment plan (late amounts are counted on their original due day). */
export function expectedByDay(loans: { terms: LoanTerms; paidCents: number; open: boolean }[], from: string, to: string, today: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of loans) {
    if (!l.open) continue;
    for (const r of scheduleRows(l.terms, l.paidCents, today, 500)) {
      if (r.due >= from && r.due <= to) m.set(r.due, (m.get(r.due) ?? 0) + r.cents);
    }
  }
  return m;
}

export type DayPoint = { day: string; collectedCents: number; expectedCents: number };
export function dailySeries(payments: { paidOn: string; amountCents: number; voided: boolean }[], expected: Map<string, number>, from: string, to: string): DayPoint[] {
  const got = new Map<string, number>();
  for (const p of payments) if (!p.voided) got.set(p.paidOn, (got.get(p.paidOn) ?? 0) + p.amountCents);
  return daysBetween(from, to).map((day) => ({ day, collectedCents: got.get(day) ?? 0, expectedCents: expected.get(day) ?? 0 }));
}

/** "Up 12% from last month" only when last month really had money in it. */
export function change(current: number, previous: number): { text: string; up: boolean } | null {
  if (!(previous > 0)) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { text: "same as last month", up: true };
  return { text: `${Math.abs(pct)}% vs last month`, up: pct > 0 };
}

export type UpcomingLoan = { id: string; customerName: string; vehicle: string; state: string; daysLate: number; nextDue: string | null; nextCents: number | null };
export function upcoming(loans: UpcomingLoan[], today: string, days: number) {
  const end = addDays(today, days);
  return loans
    .filter((l) => l.state === "active" && l.daysLate === 0 && l.nextDue && l.nextCents && l.nextDue >= today && l.nextDue <= end)
    .sort((a, b) => (a.nextDue! < b.nextDue! ? -1 : a.nextDue! > b.nextDue! ? 1 : a.customerName.localeCompare(b.customerName)));
}
