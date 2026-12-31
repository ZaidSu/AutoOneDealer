// "I sent it": a customer says they paid by Zelle or Cash App. Nothing counts toward their balance until staff confirm it.
// Confirming records a normal payment (once, even if the button is pressed twice). Denying just closes the request.
import { readyDb } from "@/lib/db";
import { todayInTexas } from "./loan-math";
import { accountsFor } from "./portal-store";
import { uuidFromText } from "./square-core";
import { recordPayment } from "./store";

export type ClaimMethod = "zelle" | "cashapp";
export type Claim = { id: string; loanId: string; customerName: string; accountNo: string; amountCents: number; method: ClaimMethod; status: "pending" | "confirmed" | "denied"; createdAt: string; decidedNote: string | null };

const row = (r: Record<string, unknown>): Claim => ({
  id: r.id as string, loanId: r.loan_id as string, customerName: (r.customer_name as string) ?? "", accountNo: (r.account_no as string) ?? "",
  amountCents: Number(r.amount_cents), method: r.method as ClaimMethod, status: r.status as Claim["status"], createdAt: r.created_at as string, decidedNote: (r.decided_note as string) ?? null,
});

export async function createClaim(phone: string, loanId: string, cents: number, method: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  if (method !== "zelle" && method !== "cashapp") return { ok: false, error: "Pick Zelle or Cash App." };
  const acct = (await accountsFor(phone)).find((a) => a.id === loanId);
  if (!acct || (acct.state !== "active" && acct.state !== "on_hold")) return { ok: false, error: "That account can't take payments." };
  if (!Number.isFinite(cents) || cents < 100) return { ok: false, error: "Enter the amount you sent (at least $1.00)." };
  if (cents > acct.leftCents) return { ok: false, error: "That is more than what is left on your account." };
  const [p] = await sql`select count(*)::int as n from bhph_payment_claims where loan_id = ${loanId} and status = 'pending'`;
  if (Number(p.n) >= 3) return { ok: false, error: "We are still checking your earlier payments. Please wait for those first." };
  await sql`insert into bhph_payment_claims (loan_id, amount_cents, method, created_by) values (${loanId}, ${cents}, ${method}, ${`portal:${phone}`})`;
  return { ok: true };
}

export async function pendingClaims(): Promise<Claim[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select c.*, c.created_at::text as created_at, l.customer_name, l.account_no from bhph_payment_claims c join bhph_loans l on l.id = c.loan_id where c.status = 'pending' order by c.created_at`;
  return rows.map(row);
}

export async function claimsFor(loanId: string): Promise<Claim[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select c.*, c.created_at::text as created_at from bhph_payment_claims c where c.loan_id = ${loanId} order by c.created_at desc limit 5`;
  return rows.map(row);
}

/** Staff checked their bank or Cash App and the money is there. `cents` lets them fix the amount if the customer typed it wrong. */
export async function confirmClaim(id: string, by: string, cents?: number, now = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const [c] = await sql`update bhph_payment_claims set status = 'confirmed', decided_by = ${by}, decided_at = now() where id = ${id} and status = 'pending' returning loan_id, amount_cents, method`;
  if (!c) return { ok: false, error: "Someone already handled this one. Refresh the page." };
  const amount = cents && cents > 0 ? cents : Number(c.amount_cents);
  const r = await recordPayment({ loanId: c.loan_id as string, amountCents: amount, paidOn: todayInTexas(now), method: c.method as "zelle" | "cashapp", reference: null, takenBy: by, note: `Customer reported the ${c.method === "zelle" ? "Zelle" : "Cash App"} payment; confirmed by staff`, requestId: uuidFromText(`claim:${id}`) }, by, now);
  if (!r.ok) {
    await sql`update bhph_payment_claims set status = 'pending', decided_by = null, decided_at = null where id = ${id}`;
    return { ok: false, error: r.error };
  }
  await sql`update bhph_payment_claims set payment_id = ${r.payment.id} where id = ${id}`;
  return { ok: true };
}

export async function denyClaim(id: string, by: string, note: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const [c] = await sql`update bhph_payment_claims set status = 'denied', decided_by = ${by}, decided_at = now(), decided_note = ${note} where id = ${id} and status = 'pending' returning id`;
  return c ? { ok: true } : { ok: false, error: "Someone already handled this one. Refresh the page." };
}
