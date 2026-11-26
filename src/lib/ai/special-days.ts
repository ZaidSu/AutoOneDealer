// Holidays and other special days: the dealership is closed, or open on different hours, for that one date.
// They win over the weekly hours everywhere: what the AI tells customers, the days it offers or books visits, and when the AI works.
// Pure (no project imports) so it is unit tested directly. Dates are "YYYY-MM-DD" in the dealership's time zone.
export type SpecialDay = { date: string; reason: string; closed: boolean; open: string; close: string };
type Hours = { open: string; close: string; closed: boolean };

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const utc = (day: string) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d); };

export const plusDay = (day: string, n: number) => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
/** "Thu, Nov 26" */
export const niceDay = (day: string) => { const d = new Date(utc(day)); return `${DOW[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };
const clock12 = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };

/** Always a clean list: bad dates dropped, one entry per date, sorted, times that don't make sense become "closed". */
export function cleanSpecialDays(input: unknown): SpecialDay[] {
  if (!Array.isArray(input)) return [];
  const byDate = new Map<string, SpecialDay>();
  for (const r of input as Partial<SpecialDay>[]) {
    const date = String(r?.date ?? "");
    if (!DATE.test(date)) continue;
    const open = TIME.test(String(r?.open)) ? String(r?.open) : "10:00";
    const close = TIME.test(String(r?.close)) ? String(r?.close) : "14:00";
    byDate.set(date, { date, reason: String(r?.reason ?? "").replace(/\s+/g, " ").trim().slice(0, 80), closed: Boolean(r?.closed) || close <= open, open, close });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 100);
}

export const specialOn = (list: SpecialDay[] | undefined, day: string) => list?.find((s) => s.date === day);

/** The opening hours for one date: a special day if there is one, otherwise the weekly hours (`weekIdx` 0 = Monday). */
export function hoursFor(hours: Hours[], special: SpecialDay[] | undefined, day: string, weekIdx: number): Hours {
  const s = specialOn(special, day);
  return s ? { open: s.open, close: s.close, closed: s.closed } : hours[weekIdx];
}

/** What the calendar the AI reads shows after a date: " — CLOSED: Thanksgiving" or " — SPECIAL HOURS 10 AM to 2 PM: Christmas Eve". */
export function dayMark(special: SpecialDay[] | undefined, day: string): string {
  const s = specialOn(special, day);
  if (!s) return "";
  return s.closed ? ` — CLOSED${s.reason ? `: ${s.reason}` : ""}` : ` — SPECIAL HOURS ${clock12(s.open)} to ${clock12(s.close)}${s.reason ? `: ${s.reason}` : ""}`;
}

/** Lines for the AI's facts: the special days in the next 60 days. Empty when there are none. */
export function specialLines(special: SpecialDay[] | undefined, today: string, days = 60): string {
  const last = plusDay(today, days);
  const rows = (special ?? []).filter((s) => s.date >= today && s.date <= last)
    .map((s) => `${niceDay(s.date)}: ${s.closed ? "CLOSED" : `OPEN ONLY ${clock12(s.open)} to ${clock12(s.close)}`}${s.reason ? `, ${s.reason}` : ""}`);
  return rows.length ? `SPECIAL DAYS (these beat the weekly hours):\n${rows.join("\n")}` : "";
}
