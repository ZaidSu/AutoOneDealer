// The Auto One Finance bill: one invoice per month, made automatically from the first bill month on.
import { readyDb } from "@/lib/db";
import { FIN_FIRST_MONTH, FIN_MONTHLY_CENTS, invoiceNumber, nextChargeDay, periodOfDay, periodsThrough } from "./finbill-core";
import { todayInTexas } from "./loan-math";

export type FinInvoice = { period: string; number: string; cents: number; status: "paid" | "due"; paidAt: string | null; method: string | null; note: string | null };

const map = (r: Record<string, unknown>): FinInvoice => ({
  period: r.period as string, number: r.number as string, cents: Number(r.cents), status: r.status === "paid" ? "paid" : "due",
  paidAt: (r.paid_at as string) ?? null, method: (r.method as string) ?? null, note: (r.note as string) ?? null,
});

/** Makes any missing monthly invoices (so the list is always complete), then returns them newest first. */
export async function finInvoices(now = new Date()): Promise<FinInvoice[]> {
  const sql = await readyDb();
  if (!sql) return [];
  for (const p of periodsThrough(FIN_FIRST_MONTH, periodOfDay(todayInTexas(now)))) {
    await sql`insert into fin_invoices (period, number, cents) values (${p}, ${invoiceNumber(p)}, ${FIN_MONTHLY_CENTS}) on conflict (period) do nothing`;
  }
  const rows = await sql`select period, number, cents, status, paid_at::text as paid_at, method, note from fin_invoices order by period desc`;
  return rows.map(map);
}

export async function finInvoice(period: string): Promise<FinInvoice | null> {
  return (await finInvoices()).find((i) => i.period === period) ?? null;
}

export async function markFinPaid(period: string, method: string, note: string | null): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  const r = await sql`update fin_invoices set status = 'paid', paid_at = now(), method = ${method.slice(0, 40)}, note = ${note ? note.slice(0, 200) : null} where period = ${period} and status <> 'paid' returning period`;
  return r.length > 0;
}

export async function markFinUnpaid(period: string): Promise<boolean> {
  const sql = await readyDb();
  if (!sql) return false;
  const r = await sql`update fin_invoices set status = 'due', paid_at = null, method = null, note = null where period = ${period} returning period`;
  return r.length > 0;
}

export const nextCharge = (now = new Date()) => ({ day: nextChargeDay(todayInTexas(now)), cents: FIN_MONTHLY_CENTS });
