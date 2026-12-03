// The Customer Board: every new customer (from the day it was turned on) and where they stand, with a reason for every move
// and a record of who did what (a person on the team, or the AI). Pure (no project imports), so it is unit tested.

export const STAGES = [
  { id: "follow_up", label: "Follow up", note: "New customers start here. Needs a call or text back.", color: "#c27c0e", soft: "#fdf0d5" },
  { id: "urgent", label: "Urgent follow-up", note: "Call today: ready to buy, asked for a person, or about to decide.", color: "#d63b3b", soft: "#fbe3e3" },
  { id: "appointment", label: "Appointment", note: "Booked to come in (by the team or the AI).", color: "#d6336c", soft: "#fbe4ee" },
  { id: "purchased", label: "Purchased", note: "Bought a car. Done deal.", color: "#22775a", soft: "#dcf3ea" },
  { id: "dead", label: "Dead deal", note: "Not buying, and why.", color: "#6b6966", soft: "#ece9e6" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];
/** Old columns (New, Interested) read as Follow up. */
export const stageOf = (v: unknown): StageId => STAGES.find((s) => s.id === v)?.id ?? "follow_up";
export const stageStyle = (id: string) => STAGES.find((s) => s.id === stageOf(id)) ?? STAGES[0];
/** The columns where someone has to do something. */
export const NEEDS_ACTION: StageId[] = ["follow_up", "urgent"];
/** Cards with the "Followed up" button (an appointment gets a confirming call too). */
export const CAN_FOLLOW_UP: StageId[] = ["follow_up", "urgent", "appointment"];
/** Who did it, when it wasn't a person: "AI" (the AI did it in a conversation) or "AutoDash" (bookkeeping, like a new lead). */
export const AI_NAME = "AI";
export const SYSTEM_NAME = "AutoDash";

/** One-click reasons for each column (a person can always type their own). */
export const QUICK_REASONS: Record<StageId, string[]> = {
  follow_up: ["Didn't answer", "Left a voicemail", "Will call back", "Thinking about it", "Waiting on down payment", "Wants numbers"],
  urgent: ["Ready to buy", "Asked for a person", "Car might sell soon", "Waiting on paperwork"],
  appointment: ["Booked a visit", "Coming in today", "Coming to see it this weekend"],
  purchased: ["Signed today", "Car delivered"],
  dead: ["Doesn't want a rebuilt title", "Price too high", "Credit didn't go through", "Not enough down payment", "Bought somewhere else", "Stopped answering", "Just looking", "Too far away", "Wrong number or spam"],
};
/** What a person picks after "Followed up". */
export const FOLLOW_UP_NOTES = ["Called, no answer", "Left a voicemail", "Texted them", "Talked to them"];

export type PipelineCard = {
  key: string; name: string; phone: string | null; email: string | null; vehicle: string | null; source: string | null;
  /** Their next booked visit (for the Appointment column). */ nextVisit: number | null;
  /** A lead with no phone or email (only a reply link, like CarsForSale's "Reply to Robert"): the link to answer them. */ link: string | null;
  repId: number | null; stage: StageId; reason: string | null; deadReason: string | null;
  enteredAt: number; stageAt: number; lastFollowedAt: number | null; lastFollowedBy: string | null; followUps: number;
  /** Who put it in its column: a person's name, "AI", or "AutoDash" for bookkeeping. */ movedBy: string | null;
};
export type PipelineEvent = {
  id: number; key: string; name: string; kind: "added" | "moved" | "followed_up" | "note";
  fromStage: StageId | null; toStage: StageId | null; reason: string | null; by: string | null; at: number;
};

export const RANGES = [
  { id: "all", label: "Everything", ms: null },
  { id: "30d", label: "Last 30 days", ms: 30 * 86400_000 },
  { id: "7d", label: "Last 7 days", ms: 7 * 86400_000 },
  { id: "24h", label: "Last 24 hours", ms: 86400_000 },
] as const;
export type RangeId = (typeof RANGES)[number]["id"];
export const rangeOf = (v: unknown): RangeId => RANGES.find((r) => r.id === v)?.id ?? "all";
/** The start of a time range (0 = from the beginning). */
export const rangeStart = (range: RangeId, now = Date.now()) => { const ms = RANGES.find((r) => r.id === range)?.ms; return ms ? now - ms : 0; };

/** A move needs a reason, and a dead deal always needs one (that's the point: why it died). */
export function checkReason(to: StageId, reason: unknown): { ok: true; reason: string } | { ok: false; error: string } {
  const r = String(reason ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (r.length < 3) return { ok: false, error: to === "dead" ? "Say why it's a dead deal (pick one or type it)." : "Add a short reason (pick one or type it)." };
  return { ok: true, reason: r };
}

/** Waiting too long: in Follow up or Urgent with nothing done for this long. Urgent is overdue sooner. */
export function isOverdue(c: Pick<PipelineCard, "stage" | "stageAt" | "lastFollowedAt">, now = Date.now()): boolean {
  const since = Math.max(c.stageAt, c.lastFollowedAt ?? 0);
  if (c.stage === "urgent") return now - since > 4 * 3600_000;
  if (c.stage === "follow_up") return now - since > 24 * 3600_000;
  return false;
}

/** How cards sit in each column: the ones waiting longest first where someone has to act, the most recent first elsewhere. */
export function sortColumn(stage: StageId, cards: PipelineCard[]): PipelineCard[] {
  const waiting = (c: PipelineCard) => Math.max(c.stageAt, c.lastFollowedAt ?? 0);
  if (stage === "appointment") return [...cards].sort((a, b) => (a.nextVisit ?? Infinity) - (b.nextVisit ?? Infinity) || b.stageAt - a.stageAt);
  return [...cards].sort((a, b) => stage === "urgent" || stage === "follow_up" ? waiting(a) - waiting(b) : b.stageAt - a.stageAt);
}

/** The numbers on the Dashboard view, for the chosen time range. */
export function pipelineTotals(cards: PipelineCard[], events: PipelineEvent[], from: number, repName: (id: number | null) => string | null = () => null) {
  const inRange = (t: number) => t >= from;
  const byStage = STAGES.map((s) => ({ ...s, count: cards.filter((c) => c.stage === s.id).length }));
  const ev = events.filter((e) => inRange(e.at));
  const people = new Map<string, { followUps: number; moves: number; purchased: number; dead: number }>();
  for (const e of ev) {
    if (!e.by || e.by === SYSTEM_NAME) continue;
    const p = people.get(e.by) ?? { followUps: 0, moves: 0, purchased: 0, dead: 0 };
    if (e.kind === "followed_up") p.followUps++;
    if (e.kind === "moved") { p.moves++; if (e.toStage === "purchased") p.purchased++; if (e.toStage === "dead") p.dead++; }
    people.set(e.by, p);
  }
  const deadReasons = new Map<string, number>();
  for (const e of ev) if (e.toStage === "dead" && e.kind !== "note" && e.reason) deadReasons.set(e.reason, (deadReasons.get(e.reason) ?? 0) + 1);
  const added = cards.filter((c) => inRange(c.enteredAt)).length;
  const purchased = ev.filter((e) => e.toStage === "purchased" && e.kind !== "note").length;
  const dead = ev.filter((e) => e.toStage === "dead" && e.kind !== "note").length;
  const repCounts = new Map<number | null, { open: number; purchased: number }>();
  for (const c of cards) {
    if (!inRange(c.enteredAt)) continue;
    const r = repCounts.get(c.repId) ?? { open: 0, purchased: 0 };
    if (c.stage === "purchased") r.purchased++; else if (c.stage !== "dead") r.open++;
    repCounts.set(c.repId, r);
  }
  return {
    byStage,
    added,
    followUps: ev.filter((e) => e.kind === "followed_up").length,
    purchased, dead,
    overdue: cards.filter((c) => isOverdue(c)).length,
    closeRate: purchased + dead > 0 ? Math.round((purchased / (purchased + dead)) * 100) : null,
    people: [...people.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.followUps + b.moves - (a.followUps + a.moves)),
    deadReasons: [...deadReasons.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    reps: [...repCounts.entries()].map(([repId, v]) => ({ repId, name: repName(repId), ...v })).sort((a, b) => b.open + b.purchased - (a.open + a.purchased)),
  };
}

/** Plain words for one line of the history: "Hasan moved Ana Ruiz to Follow up: Didn't answer". */
export function describeEvent(e: Pick<PipelineEvent, "kind" | "fromStage" | "toStage" | "reason" | "by" | "name">, withName = true): string {
  const who = e.by ?? "Someone";
  const them = withName ? ` ${e.name}` : "";
  const to = e.toStage ? stageStyle(e.toStage).label : "";
  const why = e.reason ? `: ${e.reason}` : "";
  if (e.kind === "added") return `${who === SYSTEM_NAME ? "New customer" : `${who} added${them}`}${withName && who === SYSTEM_NAME ? ` ${e.name}` : ""}${why}`;
  if (e.kind === "followed_up") return `${who} followed up with${withName ? them : " them"}${why}`;
  if (e.kind === "note") return `${who} added a note${why}`;
  return `${who} moved${withName ? them : " them"} to ${to}${why}`;
}

/** A lead that came with no phone or email is on the board under its own key ("l-" and the lead email's id). */
export const isLeadOnly = (key: string) => key.startsWith("l-");
