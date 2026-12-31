// Autopay: the customer saves a card on Square (and, if they like, a backup card). At 9 AM Texas time on the due date we charge it.
// If that fails we try the backup the same day; the next day we try the main card again, then the backup. If it still fails the account
// is flagged URGENT for staff and the customer gets a text. Card numbers never touch this server.
import { redirect } from "next/navigation";
import { readyDb } from "@/lib/db";
import { PORTAL_HOST } from "@/lib/portal-host";
import { getPreview } from "./portal-session";
import { sendText } from "@/lib/sms";
import { AUTOPAY_HOUR, autopayDay, bankConsentText, consentText, CONSENT_VERSION, nextSlot, owedNowCents, texasHour, type AttemptState, type Slot } from "./autopay-core";
import { cardFeeCents } from "./fee-core";
import { getFeeOn } from "./fee-store";
import { todayInTexas } from "./loan-math";
import { dayText, dollars } from "./money";
import { accountsFor } from "./portal-store";
import { chargeBankOnFile, chargeCardOnFile, createBankAccount, createCard, createCustomer, disableBank, disableCard, getBankAccount, SquareError } from "./square-api";
import { uuidFromText, type SquarePaymentEvent } from "./square-core";
import { listLoans, recordPayment, voidPayment, type Loan } from "./store";

export const autopayConfigured = () => Boolean(process.env.SQUARE_ACCESS_TOKEN && process.env.SQUARE_LOCATION_ID && process.env.SQUARE_APPLICATION_ID);

/** A customer with an open account must save a card before using the rest of the portal (when autopay is turned on for the dealership). */
export async function requireCardOnFile(base: string, acct: { id: string; state: string }): Promise<void> {
  if (!autopayConfigured() || (acct.state !== "active" && acct.state !== "on_hold")) return;
  if (await getPreview()) return; // staff looking at the customer's view are never sent to the card page
  if (await getAutopay(acct.id).catch(() => ({ mainLabel: "", backupLabel: null, consentAt: "" }))) return;
  redirect(`${base}/autopay?a=${acct.id}&first=1`);
}

export type AutopayInfo = { mainLabel: string; backupLabel: string | null; consentAt: string };

export async function getAutopay(loanId: string): Promise<AutopayInfo | null> {
  const sql = await readyDb();
  if (!sql) return null;
  const [r] = await sql`select main_label, backup_label, consent_at::text as consent_at from bhph_autopay where loan_id = ${loanId} and enabled`;
  return r ? { mainLabel: r.main_label as string, backupLabel: (r.backup_label as string) ?? null, consentAt: r.consent_at as string } : null;
}

/** Customer side: save a card (from the token Square's form gave the browser). The main card needs the customer's OK to the terms. */
export async function saveCard(phone: string, loanId: string, role: Slot, token: string, agreed: boolean): Promise<{ ok: true; label: string } | { ok: false; error: string }> {
  if (!autopayConfigured()) return { ok: false, error: "Autopay isn't turned on yet." };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const acct = (await accountsFor(phone)).find((a) => a.id === loanId);
  if (!acct || (acct.state !== "active" && acct.state !== "on_hold")) return { ok: false, error: "That account can't use autopay." };
  if (!token || token.length > 400) return { ok: false, error: "Enter your card again." };
  const [existing] = await sql`select square_customer_id, main_card_id, main_kind from bhph_autopay where loan_id = ${loanId}`;
  if (role === "main" && !agreed) return { ok: false, error: "Tick the box to agree to autopay." };
  if (role === "backup" && !existing) return { ok: false, error: "Save your main card first." };
  try {
    const customerId = (existing?.square_customer_id as string) ?? (await createCustomer({ key: uuidFromText(`cust:${loanId}`), name: acct.customerName, phone, reference: loanId }));
    const card = await createCard({ key: uuidFromText(`card:${loanId}:${role}:${token}`), token, customerId, name: acct.customerName });
    if (role === "main") {
      const fee = cardFeeCents(acct.paymentCents, await getFeeOn());
      const text = consentText({ paymentCents: acct.paymentCents, feeCents: fee, label: card.label });
      const old = existing?.main_card_id as string | undefined;
      await sql`insert into bhph_autopay (loan_id, square_customer_id, main_card_id, main_label, enabled, consent_at, consent_text, consent_phone)
        values (${loanId}, ${customerId}, ${card.id}, ${card.label}, true, now(), ${`[${CONSENT_VERSION}] ${text}`}, ${phone})
        on conflict (loan_id) do update set main_card_id = excluded.main_card_id, main_label = excluded.main_label, main_kind = 'card', main_auth = null, enabled = true, consent_at = now(),
          consent_text = excluded.consent_text, consent_phone = excluded.consent_phone, updated_at = now()`;
      if (old && old !== card.id) await (existing?.main_kind === "bank" ? disableBank(old) : disableCard(old));
    } else {
      await sql`update bhph_autopay set backup_card_id = ${card.id}, backup_label = ${card.label}, backup_kind = 'card', backup_auth = null, updated_at = now() where loan_id = ${loanId}`;
    }
    return { ok: true, label: card.label };
  } catch (e) {
    console.error("save card failed:", e);
    return { ok: false, error: e instanceof SquareError && e.status < 500 ? "That card wasn't accepted. Check the numbers or try another card." : "We couldn't save the card. Try again in a minute." };
  }
}

/** Bank step 1: the customer linked their bank in Square's window; save it at Square and hand back its id. */
export async function startBank(phone: string, loanId: string, role: Slot, token: string): Promise<{ ok: true; bankAccountId: string; label: string } | { ok: false; error: string }> {
  if (!autopayConfigured()) return { ok: false, error: "Autopay isn't turned on yet." };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const acct = (await accountsFor(phone)).find((a) => a.id === loanId);
  if (!acct || (acct.state !== "active" && acct.state !== "on_hold")) return { ok: false, error: "That account can't use autopay." };
  if (!token || token.length > 400) return { ok: false, error: "Link your bank again." };
  const [existing] = await sql`select square_customer_id from bhph_autopay where loan_id = ${loanId}`;
  if (role === "backup" && !existing) return { ok: false, error: "Save your main payment method first." };
  try {
    const customerId = (existing?.square_customer_id as string) ?? (await createCustomer({ key: uuidFromText(`cust:${loanId}`), name: acct.customerName, phone, reference: loanId }));
    const bank = await createBankAccount({ key: uuidFromText(`bank:${loanId}:${role}:${token}`), token, customerId });
    if (bank.status !== "VERIFIED" || !bank.debitable) return { ok: false, error: "Square could not confirm that bank account for payments. Try another account or use a card." };
    return { ok: true, bankAccountId: bank.id, label: bank.label };
  } catch (e) {
    console.error("save bank failed:", e);
    return { ok: false, error: e instanceof SquareError && e.status < 500 ? "That bank account wasn't accepted. Try another account or use a card." : "We couldn't save the bank account. Try again in a minute." };
  }
}

/** Bank step 2: the customer approved repeat charges; Square gave a reusable charge token. Save it and turn autopay on. */
export async function finishBank(phone: string, loanId: string, role: Slot, bankAccountId: string, authToken: string, agreed: boolean): Promise<{ ok: true; label: string } | { ok: false; error: string }> {
  if (!autopayConfigured()) return { ok: false, error: "Autopay isn't turned on yet." };
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "Try again in a minute." };
  const acct = (await accountsFor(phone)).find((a) => a.id === loanId);
  if (!acct || (acct.state !== "active" && acct.state !== "on_hold")) return { ok: false, error: "That account can't use autopay." };
  if (!bankAccountId || bankAccountId.length > 200 || !authToken || authToken.length > 600) return { ok: false, error: "Link your bank again." };
  if (role === "main" && !agreed) return { ok: false, error: "Tick the box to agree to autopay." };
  const [existing] = await sql`select square_customer_id, main_card_id, main_kind from bhph_autopay where loan_id = ${loanId}`;
  if (role === "backup" && !existing) return { ok: false, error: "Save your main payment method first." };
  try {
    const customerId = (existing?.square_customer_id as string) ?? (await createCustomer({ key: uuidFromText(`cust:${loanId}`), name: acct.customerName, phone, reference: loanId }));
    const bank = await getBankAccount(bankAccountId);
    if (bank.customerId && bank.customerId !== customerId) return { ok: false, error: "That bank account doesn't belong to this account. Link it again." };
    if (bank.status !== "VERIFIED" || !bank.debitable) return { ok: false, error: "Square could not confirm that bank account for payments." };
    if (role === "main") {
      const text = bankConsentText({ paymentCents: acct.paymentCents, label: bank.label });
      const old = existing?.main_card_id as string | undefined;
      await sql`insert into bhph_autopay (loan_id, square_customer_id, main_card_id, main_label, main_kind, main_auth, enabled, consent_at, consent_text, consent_phone)
        values (${loanId}, ${customerId}, ${bank.id}, ${bank.label}, 'bank', ${authToken}, true, now(), ${`[${CONSENT_VERSION}] ${text}`}, ${phone})
        on conflict (loan_id) do update set main_card_id = excluded.main_card_id, main_label = excluded.main_label, main_kind = 'bank', main_auth = excluded.main_auth, enabled = true, consent_at = now(),
          consent_text = excluded.consent_text, consent_phone = excluded.consent_phone, updated_at = now()`;
      if (old && old !== bank.id) await (existing?.main_kind === "bank" ? disableBank(old) : disableCard(old));
    } else {
      await sql`update bhph_autopay set backup_card_id = ${bank.id}, backup_label = ${bank.label}, backup_kind = 'bank', backup_auth = ${authToken}, updated_at = now() where loan_id = ${loanId}`;
    }
    return { ok: true, label: bank.label };
  } catch (e) {
    console.error("finish bank failed:", e);
    return { ok: false, error: "We couldn't save the bank account. Try again in a minute." };
  }
}

/** Turns autopay off and removes the saved cards from Square. */
export async function removeAutopay(loanId: string, by: string): Promise<void> {
  const sql = await readyDb();
  if (!sql) return;
  const [r] = await sql`delete from bhph_autopay where loan_id = ${loanId} returning main_card_id, backup_card_id, main_kind, backup_kind`;
  if (!r) return;
  await (r.main_kind === "bank" ? disableBank : disableCard)(r.main_card_id as string);
  if (r.backup_card_id) await (r.backup_kind === "bank" ? disableBank : disableCard)(r.backup_card_id as string);
  await sql`insert into bhph_events (loan_id, kind, detail, actor) values (${loanId}, 'autopay', 'Autopay turned off', ${by})`.catch(() => undefined);
}

type Outcome = "paid" | "pending" | "failed" | "wait" | "retry";

async function attempt(loan: Loan, ap: Record<string, unknown>, slot: Slot, plan: { dayNo: 0 | 1; dueOn: string }, owed: number, now: Date): Promise<Outcome> {
  const sql = (await readyDb())!;
  const today = todayInTexas(now);
  const bank = (slot === "main" ? ap.main_kind : ap.backup_kind) === "bank";
  const fee = bank ? 0 : cardFeeCents(owed, await getFeeOn()); // paying from a bank has no fee for the customer
  const [row] = await sql`insert into bhph_autopay_attempts (loan_id, due_on, day_no, slot, amount_cents, fee_cents) values (${loan.id}, ${plan.dueOn}, ${plan.dayNo}, ${slot}, ${owed}, ${fee})
    on conflict (loan_id, due_on, day_no, slot) do nothing returning id`;
  if (!row) return "wait";
  const label = (slot === "main" ? ap.main_label : ap.backup_label) as string;
  try {
    // Same key for the same try, so if this ran twice Square would still charge once.
    const key = uuidFromText(`ap:${loan.id}:${plan.dueOn}:${plan.dayNo}:${slot}`);
    const pay = bank
      ? await chargeBankOnFile({ key, customerId: ap.square_customer_id as string, authToken: (slot === "main" ? ap.main_auth : ap.backup_auth) as string, cents: owed, note: `Autopay ${loan.accountNo}`, reference: loan.accountNo })
      : await chargeCardOnFile({ key, customerId: ap.square_customer_id as string, cardId: (slot === "main" ? ap.main_card_id : ap.backup_card_id) as string, cents: owed + fee, note: `Autopay ${loan.accountNo}`, reference: loan.accountNo });
    if (pay.status === "COMPLETED") {
      const r = await recordPayment({ loanId: loan.id, amountCents: owed, paidOn: today, method: "square", reference: pay.id, takenBy: "Autopay", note: `Autopay, ${label}${fee ? `, card fee ${dollars(fee)}` : ""}`, requestId: uuidFromText(pay.id) }, "Autopay", now);
      if (!r.ok) {
        await sql`update bhph_autopay_attempts set status = 'review', square_payment_id = ${pay.id}, error = ${r.error.slice(0, 300)}, updated_at = now() where id = ${row.id}`;
        return "wait"; // money was taken but could not be posted: staff must look, and nothing else is charged
      }
      await sql`update bhph_autopay_attempts set status = 'ok', square_payment_id = ${pay.id}, payment_id = ${r.payment.id}, updated_at = now() where id = ${row.id}`;
      return "paid";
    }
    if (pay.status === "PENDING" || pay.status === "APPROVED") {
      await sql`update bhph_autopay_attempts set status = 'pending', square_payment_id = ${pay.id}, updated_at = now() where id = ${row.id}`;
      return "pending";
    }
    await sql`update bhph_autopay_attempts set status = 'failed', square_payment_id = ${pay.id}, error = ${`Square: ${pay.status}`}, updated_at = now() where id = ${row.id}`;
    return "failed";
  } catch (e) {
    if (e instanceof SquareError) {
      await sql`update bhph_autopay_attempts set status = 'failed', error = ${e.message.slice(0, 300)}, updated_at = now() where id = ${row.id}`;
      return "failed";
    }
    await sql`delete from bhph_autopay_attempts where id = ${row.id}`; // could not reach Square: the same try runs again next time
    console.error("autopay could not reach Square:", e);
    return "retry";
  }
}

/** A bank payment came back after it looked fine (not enough money, closed account...). Flag URGENT and text the customer. */
async function flagReturned(loanId: string, cents: number): Promise<void> {
  const sql = (await readyDb())!;
  const reason = `A bank payment of ${dollars(cents)} was returned or failed. Contact the customer.`;
  const [r] = await sql`update bhph_loans set urgent_at = now(), urgent_reason = ${reason} where id = ${loanId} and urgent_at is null returning phone, customer_name`;
  if (!r?.phone) return;
  const first = String(r.customer_name ?? "").trim().split(/\s+/)[0];
  const host = process.env.PORTAL_HOST || PORTAL_HOST;
  await sendText({ customerKey: null, phone: r.phone as string, sentBy: "Autopay", body: `Hi ${first}, this is Auto One Motors. Your bank payment of ${dollars(cents)} did not go through. Please call us today, or pay at https://${host}/payments so your account stays current.` }).catch(() => undefined);
}

/** Two days of trying failed: flag the account URGENT (once) and text the customer. */
async function flagUrgent(loan: Loan, owed: number, dueOn: string): Promise<boolean> {
  const sql = (await readyDb())!;
  const reason = `Autopay failed for ${dollars(owed)} due ${dayText(dueOn)}. Contact the customer.`;
  const [r] = await sql`update bhph_loans set urgent_at = now(), urgent_reason = ${reason} where id = ${loan.id} and urgent_at is null returning id`;
  if (!r) return false;
  if (loan.phone) {
    const first = loan.customerName.trim().split(/\s+/)[0];
    const host = process.env.PORTAL_HOST || PORTAL_HOST;
    await sendText({ customerKey: null, phone: loan.phone, sentBy: "Autopay", body: `Hi ${first}, this is Auto One Motors. We could not collect your payment of ${dollars(owed)} due ${dayText(dueOn)}. Please call us today, or pay at https://${host}/payments so your account stays current.` }).catch(() => undefined);
  }
  return true;
}

export async function clearUrgent(loanId: string): Promise<void> {
  const sql = await readyDb();
  if (sql) await sql`update bhph_loans set urgent_at = null, urgent_reason = null where id = ${loanId}`;
}

/** Called every few minutes by the timer. Does nothing before 9 AM Texas time. */
export async function runAutopay(now = new Date()): Promise<{ paid: number; failed: number; urgent: number }> {
  const out = { paid: 0, failed: 0, urgent: 0 };
  if (!autopayConfigured() || texasHour(now) < AUTOPAY_HOUR) return out;
  const sql = await readyDb();
  if (!sql) return out;
  await sql`delete from bhph_autopay_attempts where status = 'trying' and updated_at < now() - interval '10 minutes'`; // a run that died halfway
  const today = todayInTexas(now);
  for (const loan of (await listLoans(now)).filter((l) => l.autopayOn && l.state === "active")) {
    const plan = autopayDay(loan.money, today);
    const owed = owedNowCents(loan.money, today);
    if (!plan || owed <= 0) continue;
    const [ap] = await sql`select * from bhph_autopay where loan_id = ${loan.id} and enabled`;
    if (!ap) continue;
    for (let guard = 0; guard < 3; guard++) {
      const rows = await sql`select slot, status from bhph_autopay_attempts where loan_id = ${loan.id} and due_on = ${plan.dueOn} and day_no = ${plan.dayNo}`;
      const done = Object.fromEntries(rows.map((r) => [r.slot as string, r.status as AttemptState])) as Partial<Record<Slot, AttemptState>>;
      const slot = nextSlot(Boolean(ap.backup_card_id), done);
      if (slot === "wait") break;
      if (slot === "none") { if (plan.dayNo === 1 && (await flagUrgent(loan, owed, plan.dueOn))) out.urgent++; break; }
      const o = await attempt(loan, ap, slot, plan, owed, now);
      if (o === "paid") { out.paid++; break; }
      if (o !== "failed") break;
      out.failed++;
    }
  }
  return out;
}

/** Square says a payment we started for autopay changed (a pending one finished, or one was returned). */
export async function handleAutopayPayment(ev: SquarePaymentEvent, now = new Date()): Promise<"recorded" | "already" | "ignored" | "review" | "voided" | "failed"> {
  const sql = await readyDb();
  if (!sql) return "ignored";
  const [a] = await sql`select id, loan_id, slot, amount_cents, fee_cents, status, payment_id from bhph_autopay_attempts where square_payment_id = ${ev.paymentId}`;
  if (!a) return "ignored";
  if (ev.status === "COMPLETED") {
    if (a.status === "ok") return "already";
    if (a.status !== "pending") return "ignored";
    const r = await recordPayment({ loanId: a.loan_id as string, amountCents: Number(a.amount_cents), paidOn: todayInTexas(now), method: "square", reference: ev.paymentId, takenBy: "Autopay", note: "Autopay", requestId: uuidFromText(ev.paymentId) }, "Autopay", now);
    if (!r.ok) { await sql`update bhph_autopay_attempts set status = 'review', error = ${r.error.slice(0, 300)}, updated_at = now() where id = ${a.id}`; return "review"; }
    await sql`update bhph_autopay_attempts set status = 'ok', payment_id = ${r.payment.id}, updated_at = now() where id = ${a.id}`;
    return "recorded";
  }
  if (ev.status === "FAILED" || ev.status === "CANCELED") {
    const [k] = await sql`select (case when ${a.slot as string} = 'main' then main_kind else backup_kind end) as kind from bhph_autopay where loan_id = ${a.loan_id as string}`;
    const bank = k?.kind === "bank";
    if (a.status === "ok" && a.payment_id) {
      await voidPayment(a.payment_id as string, "Autopay payment failed or was returned (Square)", "Autopay");
      await sql`update bhph_autopay_attempts set status = 'failed', error = 'Returned after it was recorded; the payment was voided.', updated_at = now() where id = ${a.id}`;
      if (bank) await flagReturned(a.loan_id as string, Number(a.amount_cents));
      return "voided";
    }
    const [u] = await sql`update bhph_autopay_attempts set status = 'failed', updated_at = now() where id = ${a.id} and status = 'pending' returning id`;
    if (u && bank) await flagReturned(a.loan_id as string, Number(a.amount_cents)); // a bank payment fails days later, after the retry window, so tell staff now
    return "failed";
  }
  return "ignored";
}
