// The usual US holidays, so staff can mark them closed (or short hours) with one click, and so a visit booked on one gets a "check you're open" note.
// This never closes the dealership by itself: only the Special days saved under AI > Dealership info do that. Pure (no project imports), unit tested directly.
import { plusDay, type SpecialDay } from "./special-days.ts";

const dow = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday

/** "Thanksgiving", or null when the date ("YYYY-MM-DD") is an ordinary day. */
export function holidayName(day: string): string | null {
  const [y, m, d] = String(day).split("-").map(Number);
  if (!y || !m || !d) return null;
  if (m === 1 && d === 1) return "New Year's Day";
  if (m === 7 && d === 4) return "Independence Day";
  if (m === 12 && d === 24) return "Christmas Eve";
  if (m === 12 && d === 25) return "Christmas Day";
  if (m === 12 && d === 31) return "New Year's Eve";
  if (m === 5 && d >= 25 && dow(y, m, d) === 1) return "Memorial Day"; // the last Monday of May
  if (m === 9 && d <= 7 && dow(y, m, d) === 1) return "Labor Day"; // the first Monday of September
  if (m === 11 && d >= 22 && d <= 28 && dow(y, m, d) === 4) return "Thanksgiving"; // the fourth Thursday of November
  return null;
}

/** Holidays in the next `days` days that have no Special day saved yet (so the AI treats them as ordinary days). */
export function holidaysWithoutHours(today: string, saved: SpecialDay[] | undefined, days = 45): { date: string; name: string }[] {
  const out: { date: string; name: string }[] = [];
  for (let i = 0; i <= days; i++) {
    const date = plusDay(today, i);
    const name = holidayName(date);
    if (name && !(saved ?? []).some((s) => s.date === date)) out.push({ date, name });
  }
  return out;
}
