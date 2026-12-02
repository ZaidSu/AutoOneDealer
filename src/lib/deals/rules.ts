// Deals (the Deals board): every deal the dealership is working, where it stands (working, pending, done, dead) and whether
// the lender has funded it. Pure (no project imports), so it is unit tested.

export const STAGES = [
  { id: "working", label: "Working", note: "Talking numbers, waiting on the customer", color: "#2c5bb5", soft: "#e3ecfb" },
  { id: "pending", label: "Pending", note: "Sent to the lender, waiting on stips or a signature", color: "#a55a12", soft: "#fde9d7" },
  { id: "done", label: "Done deal", note: "Signed and delivered", color: "#22775a", soft: "#dcf3ea" },
  { id: "dead", label: "Dead deal", note: "Fell through", color: "#6b6966", soft: "#ece9e6" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];

export const FUNDING = [
  { id: "none", label: "No lender", short: "", bg: "", fg: "" },
  { id: "waiting", label: "Not funded yet", short: "Not funded", bg: "#fbf1cf", fg: "#856404" },
  { id: "hold", label: "Funding on hold", short: "On hold", bg: "#fbdcdc", fg: "#a12020" },
  { id: "funded", label: "Funded", short: "Funded", bg: "#d5ecdf", fg: "#1f6b45" },
] as const;
export type FundingId = (typeof FUNDING)[number]["id"];

export const LENDERS = ["Westlake", "CPS", "Western Funding", "Credit Acceptance", "Cash", "Bank or credit union", "Other"] as const;

export type Deal = {
  id: number; customerName: string; customerKey: string | null; phone: string | null; vehicle: string | null; vin: string | null;
  stage: StageId; funding: FundingId; lender: string | null; appNumber: string | null;
  amountFinanced: number | null; netCheck: number | null; holdReason: string | null; fundedAt: number | null;
  repId: number | null; notes: string; position: number; stageAt: number; createdBy: string | null; createdAt: number; updatedAt: number;
  /** Filled in from a lender's email (not typed by a person). */ fromEmail: boolean;
};
export type DealInput = Partial<Pick<Deal, "customerName" | "phone" | "vehicle" | "vin" | "stage" | "funding" | "lender" | "appNumber" | "amountFinanced" | "netCheck" | "holdReason" | "repId" | "notes">>;

export const stageOf = (v: unknown): StageId => STAGES.find((s) => s.id === v)?.id ?? "working";
export const fundingOf = (v: unknown): FundingId => FUNDING.find((f) => f.id === v)?.id ?? "none";
export const stageStyle = (id: string) => STAGES.find((s) => s.id === id) ?? STAGES[0];
export const fundingStyle = (id: string) => FUNDING.find((f) => f.id === id) ?? FUNDING[0];

const money = (v: unknown): number | null | "bad" => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(String(v).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return "bad";
  return Math.round(n * 100) / 100;
};
const line = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** What a person typed, made safe to save. Returns an error message instead when it can't be saved. */
export function cleanDeal(input: DealInput, opts: { creating: boolean }): { ok: true; value: DealInput } | { ok: false; error: string } {
  const out: DealInput = {};
  if (input.customerName !== undefined || opts.creating) {
    const name = line(input.customerName, 120);
    if (name.length < 2) return { ok: false, error: "Type the customer's name." };
    out.customerName = name;
  }
  if (input.phone !== undefined) out.phone = line(input.phone, 30) || null;
  if (input.vehicle !== undefined) out.vehicle = line(input.vehicle, 120) || null;
  if (input.vin !== undefined) {
    const vin = line(input.vin, 17).toUpperCase();
    if (vin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return { ok: false, error: "A VIN is 17 letters and numbers (no I, O or Q)." };
    out.vin = vin || null;
  }
  if (input.stage !== undefined) out.stage = stageOf(input.stage);
  if (input.funding !== undefined) out.funding = fundingOf(input.funding);
  if (input.lender !== undefined) out.lender = line(input.lender, 60) || null;
  if (input.appNumber !== undefined) out.appNumber = line(input.appNumber, 40) || null;
  for (const k of ["amountFinanced", "netCheck"] as const) {
    if (input[k] === undefined) continue;
    const m = money(input[k]);
    if (m === "bad") return { ok: false, error: "A dollar amount isn't a valid number." };
    out[k] = m;
  }
  if (input.holdReason !== undefined) out.holdReason = line(input.holdReason, 300) || null;
  if (input.repId !== undefined) out.repId = input.repId === null || String(input.repId) === "" ? null : Number(input.repId) || null;
  if (input.notes !== undefined) out.notes = String(input.notes ?? "").slice(0, 4000);
  // A lender named and no funding picked yet: it is waiting to be funded.
  if (opts.creating && out.lender && !/^cash$/i.test(out.lender) && (out.funding === undefined || out.funding === "none")) out.funding = "waiting";
  return { ok: true, value: out };
}

/** Done deals the lender hasn't paid yet: the money the dealership is still owed. */
export const awaitingFunds = (d: Pick<Deal, "stage" | "funding">) => d.stage === "done" && (d.funding === "waiting" || d.funding === "hold");

/** The numbers on the Dashboard view. */
export function dealTotals(list: Deal[]) {
  const byStage = STAGES.map((s) => ({ ...s, count: list.filter((d) => d.stage === s.id).length }));
  const live = list.filter((d) => d.stage !== "dead");
  const byFunding = FUNDING.filter((f) => f.id !== "none").map((f) => ({ ...f, count: live.filter((d) => d.funding === f.id).length, net: live.filter((d) => d.funding === f.id).reduce((n, d) => n + (d.netCheck ?? 0), 0) }));
  const byRep = new Map<number | null, { open: number; done: number }>();
  for (const d of list) {
    if (d.stage === "dead") continue;
    const r = byRep.get(d.repId) ?? { open: 0, done: 0 };
    if (d.stage === "done") r.done++; else r.open++;
    byRep.set(d.repId, r);
  }
  return {
    total: list.length,
    open: list.filter((d) => d.stage === "working" || d.stage === "pending").length,
    done: list.filter((d) => d.stage === "done").length,
    dead: list.filter((d) => d.stage === "dead").length,
    funded: live.filter((d) => d.funding === "funded").length,
    fundedNet: live.filter((d) => d.funding === "funded").reduce((n, d) => n + (d.netCheck ?? 0), 0),
    awaiting: list.filter(awaitingFunds).length,
    onHold: live.filter((d) => d.funding === "hold"),
    byStage, byFunding,
    byRep: [...byRep.entries()].map(([repId, v]) => ({ repId, ...v })).sort((a, b) => b.done + b.open - (a.done + a.open)),
  };
}

/** Where a dragged card lands between its neighbours. */
export function positionBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 1000;
  if (before === null) return after! - 1000;
  if (after === null) return before + 1000;
  return (before + after) / 2;
}

export const usd = (n: number | null | undefined, cents = false) =>
  n === null || n === undefined ? "" : n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
