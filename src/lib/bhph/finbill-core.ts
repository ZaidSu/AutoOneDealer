// The bill for the Auto One Finance software: $22.99 a month, charged ($137.94) every 6 months, on the 1st (January 1 and July 1).
// Pure helpers (relative imports only) so they can be unit tested.
export const FIN_MONTHLY_CENTS = 2299; // $22.99 a month
export const FIN_PRICE_CENTS = FIN_MONTHLY_CENTS * 6; // $137.94 per charge, every 6 months
export const FIN_INTERVAL_MONTHS = 6;
export const FIN_FIRST_MONTH = "2027-01"; // the first charge is on the 1st of this month
export const FIN_BILLED_BY = "Nawra Technologies";
export const FIN_PLAN_NAME = "Auto One Finance";

/** "2027-01" from a day like "2027-01-15". */
export const periodOfDay = (day: string) => day.slice(0, 7);
export const firstOfPeriod = (period: string) => `${period}-01`;
export function addMonths(period: string, months: number): string {
  const [y, m] = period.split("-").map(Number);
  const t = y * 12 + (m - 1) + months;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
/** The next charge month after this one. */
export const nextPeriod = (period: string) => addMonths(period, FIN_INTERVAL_MONTHS);
/** Every charge month from `start` up to and including `current` (none if the start is still in the future). */
export function periodsThrough(start: string, current: string): string[] {
  const out: string[] = [];
  for (let p = start; p <= current && out.length < 200; p = nextPeriod(p)) out.push(p);
  return out;
}
export const invoiceNumber = (period: string) => `AOF-${period}`;
export const isPeriod = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** The next day money is taken: the 1st of the first charge month, then every 6 months after that. */
export function nextChargeDay(today: string, start = FIN_FIRST_MONTH): string {
  const cur = periodOfDay(today);
  let p = start;
  for (let i = 0; i < 200 && p <= cur; i++) p = nextPeriod(p); // a charge on the 1st of the current month already happened
  return firstOfPeriod(p);
}

export function periodLabel(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
/** "January 2027 to June 2027": what one charge covers. */
export function termLabel(period: string): string {
  return `${periodLabel(period)} to ${periodLabel(addMonths(period, FIN_INTERVAL_MONTHS - 1))}`;
}
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}
