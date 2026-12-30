// Numbers for the reports page: money in by day / how / who, and how late the late loans are. Cents only.
export type ReportPayment = { paidOn: string; amountCents: number; method: string; takenBy: string; voided: boolean };

export function collections(payments: ReportPayment[], from: string, to: string) {
  const live = payments.filter((p) => !p.voided && p.paidOn >= from && p.paidOn <= to);
  const add = (m: Map<string, { cents: number; count: number }>, k: string, c: number) => {
    const e = m.get(k) ?? { cents: 0, count: 0 };
    e.cents += c; e.count += 1; m.set(k, e);
  };
  const byDay = new Map<string, { cents: number; count: number }>();
  const byMethod = new Map<string, { cents: number; count: number }>();
  const byStaff = new Map<string, { cents: number; count: number }>();
  for (const p of live) { add(byDay, p.paidOn, p.amountCents); add(byMethod, p.method, p.amountCents); add(byStaff, p.takenBy, p.amountCents); }
  const list = (m: Map<string, { cents: number; count: number }>) => [...m.entries()].map(([key, v]) => ({ key, ...v }));
  return {
    totalCents: live.reduce((t, p) => t + p.amountCents, 0),
    count: live.length,
    byDay: list(byDay).sort((a, b) => (a.key < b.key ? 1 : -1)),
    byMethod: list(byMethod).sort((a, b) => b.cents - a.cents),
    byStaff: list(byStaff).sort((a, b) => b.cents - a.cents),
  };
}

export const BUCKETS = [
  { id: "current", label: "Not late" },
  { id: "d1_14", label: "1 to 14 days late" },
  { id: "d15_30", label: "15 to 30 days late" },
  { id: "d31_60", label: "31 to 60 days late" },
  { id: "d61", label: "Over 60 days late" },
] as const;
export const bucketOf = (daysLate: number) => (daysLate <= 0 ? "current" : daysLate <= 14 ? "d1_14" : daysLate <= 30 ? "d15_30" : daysLate <= 60 ? "d31_60" : "d61");

export function aging(loans: { daysLate: number; lateCents: number; leftCents: number }[]) {
  return BUCKETS.map((b) => {
    const inB = loans.filter((l) => bucketOf(l.daysLate) === b.id);
    return { ...b, count: inB.length, lateCents: inB.reduce((t, l) => t + l.lateCents, 0), leftCents: inB.reduce((t, l) => t + l.leftCents, 0) };
  });
}

/** First and last day of the month containing a YYYY-MM-DD day. */
export function monthRange(day: string): { from: string; to: string } {
  const [y, m] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}
