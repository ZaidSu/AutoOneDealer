// Online payments through Square. The customer pays on Square's own page (we never see a card or bank number);
// Square then tells us, and we record the payment exactly like one a staff member typed in.
import { readyDb } from "@/lib/db";
import { PORTAL_HOST } from "@/lib/portal-host";
import { handleAutopayPayment } from "./autopay-store";
import { cardFeeCents } from "./fee-core";
import { getFeeOn } from "./fee-store";
import { accountsFor } from "./portal-store";
import { todayInTexas } from "./loan-math";
import { MIN_ONLINE_CENTS, paymentLinkBody, squareBase, SQUARE_VERSION, uuidFromText, type SquarePaymentEvent } from "./square-core";
import { recordPayment, voidPayment } from "./store";

export const squareConfigured = () => Boolean(process.env.SQUARE_ACCESS_TOKEN && process.env.SQUARE_LOCATION_ID && process.env.SQUARE_WEBHOOK_SIGNATURE_KEY);

/** The exact address registered for notifications in Square (it is part of what Square signs). */
export const webhookUrl = () => process.env.SQUARE_WEBHOOK_URL || "https://staff.autoonemotorstx.com/api/square/webhook";

/** Customer side: a Square payment page for this much on one of their own accounts. */
export async function createCheckout(phone: string, loanId: string, cents: number): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!squareConfigured()) return { ok: false, error: "Online payments aren't turned on yet." };
  if (!Number.isInteger(cents) || cents < MIN_ONLINE_CENTS) return { ok: false, error: "The smallest online payment is $1.00." };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const acct = (await accountsFor(phone)).find((a) => a.id === loanId); // only the signed-in customer's own accounts
  if (!acct || acct.state === "paid_off" || acct.state === "closed") return { ok: false, error: "That account can't take a payment." };
  if (cents > acct.leftCents) return { ok: false, error: "That is more than what is left to pay." };
  const fee = cardFeeCents(cents, await getFeeOn()); // the customer pays the card fee, never the dealership
  const [row] = await sql`insert into bhph_online_payments (loan_id, amount_cents, fee_cents, created_by) values (${loanId}, ${cents}, ${fee}, ${"portal:" + phone}) returning id`;
  try {
    const host = process.env.PORTAL_HOST || PORTAL_HOST;
    const res = await fetch(`${squareBase(process.env.SQUARE_ENV)}/v2/online-checkout/payment-links`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`, "Square-Version": process.env.SQUARE_VERSION || SQUARE_VERSION, "Content-Type": "application/json" },
      body: JSON.stringify(paymentLinkBody({ key: row.id as string, locationId: process.env.SQUARE_LOCATION_ID!, accountNo: acct.accountNo, customerName: acct.customerName, cents, feeCents: fee, phone, redirectUrl: `https://${host}/payments?paid=1&a=${loanId}` })),
    });
    const json = (await res.json().catch(() => ({}))) as { payment_link?: { url?: string; long_url?: string; order_id?: string }; errors?: { detail?: string }[] };
    const link = json.payment_link;
    const url = link?.url ?? link?.long_url;
    if (!res.ok || !url || !link?.order_id) throw new Error(json.errors?.[0]?.detail ?? `Square answered ${res.status}`);
    await sql`update bhph_online_payments set square_order_id = ${link.order_id}, link_url = ${url}, updated_at = now() where id = ${row.id}`;
    return { ok: true, url };
  } catch (e) {
    await sql`update bhph_online_payments set status = 'failed', note = ${e instanceof Error ? e.message.slice(0, 300) : "failed"}, updated_at = now() where id = ${row.id}`;
    console.error("square checkout failed:", e);
    return { ok: false, error: "We couldn't open the payment page. Try again, or pay another way." };
  }
}

export type SquareOutcome = "recorded" | "already" | "ignored" | "review" | "voided" | "failed";

/** Square says a payment changed. COMPLETED records it once (a repeat changes nothing); FAILED or CANCELED after that takes it back. */
export async function handlePaymentEvent(ev: SquarePaymentEvent, now = new Date()): Promise<SquareOutcome> {
  const sql = await readyDb();
  if (!sql) return "ignored";
  if (!ev.orderId) return handleAutopayPayment(ev, now);
  const [row] = await sql`select id, loan_id, amount_cents, fee_cents, status, payment_id from bhph_online_payments where square_order_id = ${ev.orderId}`;
  if (!row) return handleAutopayPayment(ev, now); // an autopay payment, or one taken some other way in Square (ignored)
  const requestId = uuidFromText(ev.paymentId);

  if (ev.status === "COMPLETED") {
    if (row.status === "paid") return "already";
    const expected = Number(row.amount_cents) + Number(row.fee_cents);
    if (ev.amountCents !== expected) {
      await sql`update bhph_online_payments set status = 'review', square_payment_id = ${ev.paymentId}, note = ${`Square took ${ev.amountCents / 100} but ${expected / 100} was asked for.`}, updated_at = now() where id = ${row.id}`;
      return "review";
    }
    const r = await recordPayment({ loanId: row.loan_id as string, amountCents: Number(row.amount_cents), paidOn: todayInTexas(now), method: "square", reference: ev.paymentId, takenBy: "Online payment", note: `Paid online (Square)${Number(row.fee_cents) ? `, card fee $${(Number(row.fee_cents) / 100).toFixed(2)}` : ""}`, requestId }, "Square", now);
    if (!r.ok) {
      // The money was taken but can't be posted (for example the account was paid off another way meanwhile). A person must look.
      await sql`update bhph_online_payments set status = 'review', square_payment_id = ${ev.paymentId}, note = ${r.error.slice(0, 300)}, updated_at = now() where id = ${row.id}`;
      return "review";
    }
    await sql`update bhph_online_payments set status = 'paid', square_payment_id = ${ev.paymentId}, payment_id = ${r.payment.id}, note = null, updated_at = now() where id = ${row.id}`;
    return r.again ? "already" : "recorded";
  }

  if (ev.status === "FAILED" || ev.status === "CANCELED") {
    if (row.status === "paid" && row.payment_id) {
      await voidPayment(row.payment_id as string, "Online payment failed or was returned (Square)", "Square");
      await sql`update bhph_online_payments set status = 'failed', note = 'Failed or returned after it was recorded; the payment was voided.', updated_at = now() where id = ${row.id}`;
      return "voided";
    }
    await sql`update bhph_online_payments set status = 'failed', square_payment_id = ${ev.paymentId}, updated_at = now() where id = ${row.id} and status <> 'paid'`;
    return "failed";
  }
  return "ignored"; // APPROVED or PENDING: wait for the final word
}

/** Online payments that took money but could not be posted: shown to staff until someone deals with them. */
export async function paymentsNeedingReview(): Promise<{ id: string; loanId: string; customerName: string; accountNo: string; amountCents: number; squarePaymentId: string | null; note: string | null }[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select o.id, o.loan_id, o.amount_cents, o.square_payment_id, o.note, l.customer_name, l.account_no, o.updated_at
    from bhph_online_payments o join bhph_loans l on l.id = o.loan_id where o.status = 'review'
    union all
    select a.id, a.loan_id, a.amount_cents + a.fee_cents, a.square_payment_id, a.error, l.customer_name, l.account_no, a.updated_at
    from bhph_autopay_attempts a join bhph_loans l on l.id = a.loan_id where a.status = 'review'
    order by updated_at desc`;
  return rows.map((r) => ({ id: r.id as string, loanId: r.loan_id as string, customerName: r.customer_name as string, accountNo: r.account_no as string, amountCents: Number(r.amount_cents), squarePaymentId: (r.square_payment_id as string) ?? null, note: (r.note as string) ?? null }));
}
export async function dismissReview(id: string): Promise<void> {
  const sql = await readyDb();
  if (sql) await sql`update bhph_online_payments set status = 'handled', updated_at = now() where id = ${id} and status = 'review'`;
  if (sql) await sql`update bhph_autopay_attempts set status = 'failed', error = 'Handled by staff', updated_at = now() where id = ${id} and status = 'review'`;
}
