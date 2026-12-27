// When a customer goes quiet, the AI checks back ONCE, ever, and then leaves them alone (so a customer who never answers gets two texts
// in total: the first one and the follow-up).
// Pure logic, no project imports (unit tested directly).

export const MAX_FOLLOW_UPS = 1;
export const DEFAULT_FIRST_DAYS = 1;
export const DEFAULT_SECOND_DAYS = 3;
/** A follow-up that couldn't go out on time (AI off, long weekend) is dropped after this many extra days, not sent weeks late. */
export const LATE_DAYS = 4;
const DAY = 86400_000;

export function cleanFollowupDays(value: unknown, fallback: number): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 && n <= 14 ? n : fallback;
}

// What a customer says when they are done: not interested, bought elsewhere, wrong person, stop writing.
const NO = new RegExp([
  String.raw`\bnot (?:really )?interested\b`, String.raw`\bno longer (?:interested|looking|need|in the market)\b`, String.raw`\bno,? thank(?:s| you)\b`,
  String.raw`\b(?:i|we) (?:already )?(?:bought|purchased)\b`, String.raw`\balready (?:bought|purchased|got|found|have) (?:a |an |one|another|something)`,
  String.raw`\b(?:got|found) (?:a |one |another |something )?(?:car |vehicle |truck )?(?:elsewhere|somewhere else)\b`, String.raw`\bwent (?:with (?:another|a different|something else)|somewhere else|elsewhere)\b`,
  String.raw`\bstop (?:texting|emailing|contacting|messaging|calling|sending)\b`, String.raw`\b(?:don['’]?t|do not) (?:text|email|contact|message|call) (?:me|us)\b`,
  String.raw`\bleave me alone\b`, String.raw`\bwrong (?:number|person)\b`, String.raw`\bremove (?:me|my)\b`, String.raw`\bunsubscribe\b`, String.raw`\bnever ?mind\b`,
  String.raw`\bnot looking (?:anymore|any more)\b`, String.raw`\b(?:i['’]?ll|i will|we['’]?ll|we will|going to|gonna) pass\b`, String.raw`\bnot going to (?:work|make it|come)\b`,
  String.raw`\bno me interesa\b`, String.raw`\bno gracias\b`, String.raw`\bno estoy interesad[oa]\b`, String.raw`\bya compr(?:é|e\b)`, String.raw`\bnumero equivocado\b`,
].join("|"), "i");
export const saidNo = (text: string | null | undefined) => NO.test(String(text ?? "").split(/\n\s*(?:on .{0,80}wrote:|-{3,}\s*original message|sent from my)/i)[0]);

export type FollowupInput = {
  /** When we last wrote to them (that actually went out). */
  lastOutAt: number | null;
  /** When they last wrote to us. */
  lastInAt: number | null;
  /** Earlier follow-ups, as the times they were made. */
  done: number[];
  /** Conversations quiet since before this are left as they are (set when follow-ups were first turned on). */
  since: number;
  now: number;
  firstDays: number;
  secondDays: number;
};

/** Which follow-up is due now (1 or 2), or null. */
export function followupDue(i: FollowupInput): 1 | 2 | null {
  if (i.done.length >= MAX_FOLLOW_UPS) return null;
  if (!i.lastOutAt || i.lastOutAt < i.since) return null;
  if (i.lastInAt && i.lastInAt >= i.lastOutAt) return null; // they are waiting on us, not the other way round
  const wait = (i.done.length === 0 ? i.firstDays : i.secondDays) * DAY;
  const quiet = i.now - Math.max(i.lastOutAt, ...i.done);
  if (quiet < wait || quiet > wait + LATE_DAYS * DAY) return null;
  return i.done.length === 0 ? 1 : 2;
}
