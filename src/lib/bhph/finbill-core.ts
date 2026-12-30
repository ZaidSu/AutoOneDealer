// The monthly bill for the Auto One Finance software. Pure helpers (relative imports only) so they can be unit tested.
export const FIN_MONTHLY_CENTS = 2099; // $20.99 a month
export const FIN_FIRST_MONTH = "2027-01"; // the first bill is for this month and is charged on its 1st
export const FIN_BILLED_BY = "Nawra Technologies";
export const FIN_PLAN_NAME = "Auto One Finance";

export type FinInvoiceState = "paid" | "due";

/** "2027-01" from a day like "2027-01-15". */
export const periodOfDay = (day: string) => day.slice(0, 7);
export const firstOfPeriod = (period: string) => `${period}-01`;
export function nextPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}
/** Every month from `start` up to and including `current` (none if the start is still in the future). */
export function periodsThrough(start: string, current: string): string[] {
  const out: string[] = [];
  for (let p = start; p <= current && out.length < 600; p = nextPeriod(p)) out.push(p);
  return out;
}
export const invoiceNumber = (period: string) => `AOF-${period}`;
export const isPeriod = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** The next day money is taken: the 1st of the first bill month, or of next month once billing has started. */
export function nextChargeDay(today: string, start = FIN_FIRST_MONTH): string {
  const cur = periodOfDay(today);
  if (cur < start) return firstOfPeriod(start);
  return firstOfPeriod(nextPeriod(cur));
}

export function periodLabel(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}
