// The customer pipeline: every new customer (from the day it was turned on) and where they stand, with a reason for every move
// and a record of who followed up with whom. Pure (no project imports), so it is unit tested.

export const STAGES = [
  { id: "new", label: "New", note: "Just came in. Nobody has talked to them yet.", color: "#2c5bb5", soft: "#e3ecfb" },
  { id: "urgent", label: "Urgent follow-up", note: "Call today: ready to buy, asked for a person, or coming in.", color: "#d63b3b", soft: "#fbe3e3" },
  { id: "follow_up", label: "Follow up", note: "Needs a call or text back.", color: "#c27c0e", soft: "#fdf0d5" },
  { id: "interested", label: "Interested", note: "Talking and interested. Waiting on them.", color: "#7048e8", soft: "#ede7fd" },
  { id: "purchased", label: "Purchased", note: "Bought a car. Done deal.", color: "#22775a", soft: "#dcf3ea" },
  { id: "dead", label: "Dead deal", note: "Not buying, and why.", color: "#6b6966", soft: "#ece9e6" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];
export const stageOf = (v: unknown): StageId => STAGES.find((s) => s.id === v)?.id ?? "new";
export const stageStyle = (id: string) => STAGES.find((s) => s.id === id) ?? STAGES[0];
/** The columns where someone has to do something. */
export const NEEDS_ACTION: StageId[] = ["new", "urgent", "follow_up"];

/** One-click reasons for each column (a person can always type their own). */
export const QUICK_REASONS: Record<StageId, string[]> = {
  new: ["Moved back to New"],
  urgent: ["Ready to buy", "Asked for a person", "Coming in today", "Car might sell soon"],
  follow_up: ["Didn't answer", "Left a voicemail", "Will call back", "Thinking about it", "Waiting on down payment"],
  interested: ["Likes the car", "Coming to see it", "Wants numbers", "Waiting on paperwork"],
  purchased: ["Signed today", "Car delivered"],
  dead: ["Doesn't want a rebuilt title", "Price too high", "Credit didn't go through", "Not enough down payment", "Bought somewhere else", "Stopped answering", "Just looking", "Too far away", "Wrong number or spam"],
};
/** What a person picks after "Followed up". */
export const FOLLOW_UP_NOTES = ["Called, no answer", "Left a voicemail", "Texted them", "Talked to them"];

export type PipelineCard = {
  key: string; name: string; phone: string | null; email: string | null; vehicle: string | null; source: string | null;
  repId: number | null; stage: StageId; reason: string | null; deadReason: string | null;
  enteredAt: number; stageAt: number; lastFollowedAt: number | null; lastFollowedBy: string | null; followUps: number;
  /** Who put it in its column (a person's name, or "AutoDash" when it moved by itself). */ movedBy: string | null;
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

/** Waiting too long: in New, Urgent or Follow up with nothing done for this long. Urgent is overdue sooner. */
export function isOverdue(c: Pick<PipelineCard, "stage" | "stageAt" | "lastFollowedAt">, now = Date.now()): boolean {
  const since = Math.max(c.stageAt, c.lastFollowedAt ?? 0);
  if (c.stage === "urgent") return now - since > 4 * 3600_000;
  if (c.stage === "new" || c.stage === "follow_up") return now - since > 24 * 3600_000;
  return false;
}

/** How cards sit in each column: the ones waiting longest first where someone has to act, the most recent first elsewhere. */
export function sortColumn(stage: StageId, cards: PipelineCard[]): PipelineCard[] {
  const waiting = (c: PipelineCard) => Math.max(c.stageAt, c.lastFollowedAt ?? 0);
  return [...cards].sort((a, b) => stage === "urgent" || stage === "follow_up" ? waiting(a) - waiting(b) : b.stageAt - a.stageAt);
}

/** The numbers on the Dashboard view, for the chosen time range. */
export function pipelineTotals(cards: PipelineCard[], events: PipelineEvent[], from: number, repName: (id: number | null) => string | null = () => null) {
  const inRange = (t: number) => t >= from;
  const byStage = STAGES.map((s) => ({ ...s, count: cards.filter((c) => c.stage === s.id).length }));
  const ev = events.filter((e) => inRange(e.at));
  const people = new Map<string, { followUps: number; moves: number; purchased: number; dead: number }>();
  for (const e of ev) {
    if (!e.by || e.by === "AutoDash") continue;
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
  if (e.kind === "added") return `${who === "AutoDash" ? "New customer" : `${who} added${them}`}${withName && who === "AutoDash" ? ` ${e.name}` : ""}${why}`;
  if (e.kind === "followed_up") return `${who} followed up with${withName ? them : " them"}${why}`;
  if (e.kind === "note") return `${who} added a note${why}`;
  return `${who} moved${withName ? them : " them"} to ${to}${why}`;
}
