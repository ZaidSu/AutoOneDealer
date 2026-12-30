// Cents in, dollars out. Never decimals for money.

/** "$450.00" from 45000. */
export function dollars(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

/** What someone typed ("450", "$1,200.50") to whole cents. Junk, zero and negatives give null. */
export function centsFromTyped(value: unknown): number | null {
  const text = String(value ?? "").trim().replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 100_000_000) return null; // over $1,000,000 is a typing mistake
  return cents;
}

/** Like centsFromTyped but may be zero (an amount that is allowed to be none). */
export function centsFromTypedOrZero(value: unknown): number | null {
  const text = String(value ?? "").trim().replace(/[$,\s]/g, "");
  if (text === "" || /^0+(\.0{1,2})?$/.test(text)) return 0;
  return centsFromTyped(text);
}

/** Dates in the hub are plain days, "2027-01-05". */
export function isDay(value: unknown): value is string {
  const s = String(value ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s;
}

/** "Jan 5, 2027" from "2027-01-05" (no time zone surprises). */
export function dayText(day: string | null | undefined): string {
  if (!day) return "";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "Jan 5" without the year. */
export function dayShort(day: string | null | undefined): string {
  if (!day) return "";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
