// Dates for visits, worked out by code instead of by the AI. A language model is unreliable at "what date is next Tuesday",
// so the AI is given a calendar to read from, and the customer's day words ("tuesday", "tomorrow", "next friday") are turned
// into a date here. Pure (no project imports) so it can be unit tested directly. Days are "YYYY-MM-DD" in the dealership's time zone.

import { dayMark, hoursFor, type SpecialDay } from "./special-days.ts";

const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const utc = (day: string) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d); };
export const plusDays = (day: string, n: number) => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
/** 0 = Sunday ... 6 = Saturday. */
export const weekdayIndex = (day: string) => new Date(utc(day)).getUTCDay();
export const weekdayName = (day: string) => NAMES[weekdayIndex(day)];

/** "Tue, Oct 20" */
export function shortDate(day: string): string {
  const d = new Date(utc(day));
  return `${NAMES[d.getUTCDay()].slice(0, 3)}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
/** "Tuesday, October 20" style for the AI: weekday, month and day. */
export function longDate(day: string): string {
  const d = new Date(utc(day));
  return `${NAMES[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** The next `n` days as a list the AI reads dates from, with today and tomorrow marked. */
export function calendarTable(today: string, n = 21, special?: SpecialDay[]): string {
  const lines: string[] = [];
  let marked = false;
  for (let i = 0; i < n; i++) {
    const day = plusDays(today, i);
    const mark = dayMark(special, day);
    marked ||= Boolean(mark);
    lines.push(`${longDate(day)}, ${day.slice(0, 4)} = ${day}${i === 0 ? " (TODAY)" : i === 1 ? " (tomorrow)" : ""}${mark}`);
  }
  // Days marked CLOSED are holidays: no visits are offered or confirmed then.
  if (marked) lines.push("A day marked CLOSED: the dealership is closed, so never suggest, offer or confirm a visit that day (say we're closed, give the reason if there is one, and offer the next day we're open). A day marked SPECIAL HOURS: only offer times inside those hours.");
  return lines.join("\n");
}

const WEEKDAY_WORDS: [RegExp, number][] = [
  [/\bsun(day)?\b/, 0], [/\bmon(day)?\b/, 1], [/\btue(s|sday)?\b/, 2], [/\bwed(nesday)?\b/, 3],
  [/\bthu(r|rs|rsday)?\b/, 4], [/\bfri(day)?\b/, 5], [/\bsat(urday)?\b/, 6],
];

/** Turns the customer's day words into a date. `today` is the day they wrote it; `time` ("18:00") and `nowClock` ("09:30") decide
 *  whether "Tuesday" said on a Tuesday means later today or next week. Returns null if it can't tell. */
export function resolveDay(phrase: string, today: string, time = "12:00", nowClock = "00:00"): string | null {
  const p = String(phrase ?? "").toLowerCase().replace(/[^a-z0-9\- ]/g, " ").replace(/\s+/g, " ").trim();
  if (!p) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return Number.isNaN(utc(p)) ? null : p;
  if (/\bday after tomorrow\b/.test(p)) return plusDays(today, 2);
  if (/\b(tomorrow|tmrw|tmr)\b/.test(p)) return plusDays(today, 1);
  if (/\b(today|tonight|this evening|this afternoon|this morning)\b/.test(p)) return today;
  for (const [re, idx] of WEEKDAY_WORDS) {
    if (!re.test(p)) continue;
    const todayIdx = weekdayIndex(today);
    if (/\bnext\b/.test(p)) {
      // "next Tuesday" = that day in the following Monday-to-Sunday week.
      const sinceMonday = (todayIdx + 6) % 7;
      return plusDays(today, -sinceMonday + 7 + ((idx + 6) % 7));
    }
    let diff = (idx - todayIdx + 7) % 7;
    if (diff === 0 && time <= nowClock) diff = 7; // that time already passed today, so they mean next week
    return plusDays(today, diff);
  }
  return null;
}

export type DayHours = { open: string; close: string; closed: boolean };
/** Is a visit at `day` `time` inside the opening hours? (hours: Monday first.) Unknown hours count as fine. */
export function withinOpeningHours(hours: DayHours[] | undefined, day: string, time: string, special?: SpecialDay[]): boolean {
  if (!Array.isArray(hours) || hours.length !== 7) return true;
  const h = hoursFor(hours, special, day, (weekdayIndex(day) + 6) % 7);
  return Boolean(h) && !h.closed && time >= h.open && time < h.close;
}

export type VisitCheck = { ok: boolean; time: string; /** The time was changed (12 AM read as 12 PM). */ fixed: boolean; /** Why the visit can't be booked, when ok is false. */ why: string | null };
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
/** Can the AI book a visit at `day` `time`? A closed day (a holiday or a weekly day off) is never booked. A time that came through
 *  as the middle of the night ("12" read as 12 AM) is fixed to the same hour in the day when that fits the opening hours.
 *  A time more than 2 hours outside the opening hours is not booked. Slightly outside is booked (the note tells staff to check). */
export function checkVisit(hours: DayHours[] | undefined, day: string, time: string, special?: SpecialDay[]): VisitCheck {
  const fine: VisitCheck = { ok: true, time, fixed: false, why: null };
  if (!Array.isArray(hours) || hours.length !== 7) return fine;
  const h = hoursFor(hours, special, day, (weekdayIndex(day) + 6) % 7);
  if (!h || h.closed) return { ok: false, time, fixed: false, why: "the dealership is closed that day" };
  if (time >= h.open && time < h.close) return fine;
  const [hh, mm] = time.split(":").map(Number);
  if (hh < 12) {
    const later = `${String(hh + 12).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    if (later >= h.open && later < h.close) return { ok: true, time: later, fixed: true, why: null };
  }
  if (mins(time) < mins(h.open) - 120 || mins(time) >= mins(h.close) + 120) return { ok: false, time, fixed: false, why: "that time is well outside opening hours" };
  return fine;
}

/** "Tue Oct 13, 9:51 PM": when a message was sent, so the AI can tell which day "tomorrow" meant. */
export function stamp(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(ms)).replace(",", "");
}

/** "18:00" -> "6:00 PM" */
export function clock12(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
