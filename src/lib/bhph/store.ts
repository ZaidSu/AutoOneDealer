// Buy Here Pay Here: reading and saving loans. The money rules live in loan-math.ts; this file only moves rows.
// Payments are never edited or deleted: a mistake is voided with a reason and stays on the loan with a line through it.
import type { Sql, TransactionSql } from "postgres";
import { readyDb } from "@/lib/db";
import { loanStatus, statusWord, todayInTexas, type Freq, type LoanStatus, type LoanTerms, type Tone } from "./loan-math";
import { dollars } from "./money";

export type LoanState = "active" | "on_hold" | "paid_off" | "repossessed" | "closed";
export type PayMethod = "cash" | "check" | "card" | "transfer" | "other" | "square" | "zelle" | "cashapp";

export type Promise_ = { id: string; amountCents: number; promisedFor: string; note: string | null; kept: boolean; createdAt: number };

export type Loan = {
  id: string;
  accountNo: string; // AO-1001 style, shown to staff and customers
  customerName: string;
  phone: string | null;
  email: string | null;
  vehicle: string;
  vin: string | null;
  vinEnding: string | null;
  stockNumber: string | null;
  contractDate: string | null;
  startingCents: number; // what was owed the day it was added, before adjustments
  adjustmentCents: number;
  balanceAsOf: string;
  paymentCents: number;
  frequency: Freq;
  semimonthlyDays: [number, number] | null;
  firstDue: string;
  behindAtStartCents: number;
  behindSince: string | null;
  officialSystem: string;
  officialAccount: string | null;
  state: LoanState;
  stateNote: string | null;
  createdAt: number;
  // worked out each time, never stored
  paidCents: number;
  lastPaidOn: string | null;
  money: LoanStatus;
  word: string;
  tone: Tone;
  promise: Promise_ | null;
  urgent: { at: string; reason: string } | null; // autopay failed twice: someone has to contact the customer
  autopayOn: boolean;
};

export type Payment = {
  id: string; receiptNo: number; loanId: string; amountCents: number; paidOn: string; method: PayMethod; reference: string | null;
  takenBy: string; note: string | null; recordedBy: string | null; createdAt: number;
  voidedAt: number | null; voidedBy: string | null; voidReason: string | null;
};
export type Adjustment = { id: string; amountCents: number; reason: string; recordedBy: string | null; createdAt: number };
export type Note = { id: string; body: string; recordedBy: string | null; createdAt: number };
export type LoanEvent = { id: number; kind: string; detail: string | null; actor: string | null; createdAt: number };

export type LoanDetail = { loan: Loan; payments: Payment[]; adjustments: Adjustment[]; promises: Promise_[]; notes: Note[]; events: LoanEvent[] };

const n = (v: unknown) => Number(v ?? 0);
const ms = (v: unknown) => new Date(v as string).getTime();

type Row = Record<string, unknown>;

function toLoan(r: Row, today: string): Loan {
  const days = (r.semimonthly_days as number[] | null) ?? null;
  const loan: Loan = {
    id: r.id as string,
    accountNo: `AO-${1000 + n(r.account_no)}`,
    urgent: r.urgent_at ? { at: r.urgent_at as string, reason: (r.urgent_reason as string) ?? "" } : null,
    autopayOn: Boolean(r.autopay_on),
    customerName: r.customer_name as string,
    phone: (r.phone as string) ?? null,
    email: (r.email as string) ?? null,
    vehicle: r.vehicle as string,
    vin: (r.vin as string) ?? null,
    vinEnding: (r.vin_ending as string) ?? null,
    stockNumber: (r.stock_number as string) ?? null,
    contractDate: (r.contract_date as string) ?? null,
    startingCents: n(r.starting_cents),
    adjustmentCents: n(r.adjustment_cents),
    balanceAsOf: r.balance_as_of as string,
    paymentCents: n(r.payment_cents),
    frequency: r.frequency as Freq,
    semimonthlyDays: days && days.length === 2 ? [days[0], days[1]] : null,
    firstDue: r.first_due as string,
    behindAtStartCents: n(r.behind_at_start_cents),
    behindSince: (r.behind_since as string) ?? null,
    officialSystem: (r.official_system as string) ?? "paper",
    officialAccount: (r.official_account as string) ?? null,
    state: r.status as LoanState,
    stateNote: (r.status_note as string) ?? null,
    createdAt: ms(r.created_at),
    paidCents: n(r.paid_cents),
    lastPaidOn: (r.last_paid_on as string) ?? null,
    money: { leftCents: 0, lateCents: 0, daysLate: 0, next: null },
    word: "",
    tone: "good",
    promise: r.promise_id
      ? { id: r.promise_id as string, amountCents: n(r.promise_cents), promisedFor: r.promise_for as string, note: (r.promise_note as string) ?? null, kept: Boolean(r.promise_kept), createdAt: ms(r.promise_created) }
      : null,
  };
  loan.money = loanStatus(termsOf(loan), loan.paidCents, today);
  const w = statusWord(loan.state, loan.money, today);
  loan.word = w.word;
  loan.tone = w.tone;
  return loan;
}

/** The terms the money rules need. Adjustments change the starting balance, up or down. */
export function termsOf(l: Pick<Loan, "startingCents" | "adjustmentCents" | "paymentCents" | "firstDue" | "frequency" | "semimonthlyDays" | "behindAtStartCents" | "behindSince">): LoanTerms {
  return {
    startingCents: l.startingCents + l.adjustmentCents,
    paymentCents: l.paymentCents,
    firstDue: l.firstDue,
    freq: l.frequency,
    semimonthlyDays: l.semimonthlyDays ?? undefined,
    behindAtStartCents: l.behindAtStartCents || undefined,
    behindSince: l.behindSince,
  };
}

const LOAN_SELECT = (sql: Sql | TransactionSql) => sql`
  select l.id, l.account_no, l.customer_name, l.phone, l.email, l.vehicle, l.vin, l.vin_ending, l.stock_number, l.contract_date::text as contract_date,
         l.starting_cents, l.balance_as_of::text as balance_as_of, l.payment_cents, l.frequency, l.semimonthly_days, l.first_due::text as first_due,
         l.behind_at_start_cents, l.behind_since::text as behind_since, l.urgent_at::text as urgent_at, l.urgent_reason,
         exists (select 1 from bhph_autopay ap where ap.loan_id = l.id and ap.enabled) as autopay_on, l.official_system, l.official_account, l.status, l.status_note, l.created_at,
         coalesce((select sum(amount_cents) from bhph_adjustments a where a.loan_id = l.id), 0) as adjustment_cents,
         coalesce((select sum(amount_cents) from bhph_payments p where p.loan_id = l.id and p.voided_at is null), 0) as paid_cents,
         (select max(paid_on)::text from bhph_payments p where p.loan_id = l.id and p.voided_at is null) as last_paid_on,
         pr.id as promise_id, pr.amount_cents as promise_cents, pr.promised_for::text as promise_for, pr.note as promise_note, pr.created_at as promise_created,
         (pr.id is not null and exists (select 1 from bhph_payments y where y.loan_id = l.id and y.voided_at is null
            and y.created_at >= pr.created_at)) as promise_kept
  from bhph_loans l
  left join lateral (select * from bhph_promises where loan_id = l.id order by created_at desc limit 1) pr on true`;

export async function listLoans(now = new Date()): Promise<Loan[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const today = todayInTexas(now);
  const rows = await LOAN_SELECT(sql);
  return rows.map((r) => toLoan(r, today));
}

export async function getLoanDetail(id: string, now = new Date()): Promise<LoanDetail | null> {
  const sql = await readyDb();
  if (!sql || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const today = todayInTexas(now);
  const rows = await sql`${LOAN_SELECT(sql)} where l.id = ${id}`;
  if (!rows[0]) return null;
  const [payments, adjustments, promises, notes, events] = await Promise.all([
    sql`select id, receipt_no, loan_id, amount_cents, paid_on::text as paid_on, method, reference, taken_by, note, recorded_by, created_at, voided_at, voided_by, void_reason
        from bhph_payments where loan_id = ${id} order by paid_on desc, created_at desc`,
    sql`select id, amount_cents, reason, recorded_by, created_at from bhph_adjustments where loan_id = ${id} order by created_at desc`,
    sql`select p.id, p.amount_cents, p.promised_for::text as promised_for, p.note, p.created_at,
               exists (select 1 from bhph_payments y where y.loan_id = p.loan_id and y.voided_at is null and y.created_at >= p.created_at) as kept
        from bhph_promises p where p.loan_id = ${id} order by p.created_at desc`,
    sql`select id, body, recorded_by, created_at from bhph_notes where loan_id = ${id} order by created_at desc`,
    sql`select id, kind, detail, actor, created_at from bhph_events where loan_id = ${id} order by created_at desc, id desc limit 200`,
  ]);
  return {
    loan: toLoan(rows[0], today),
    payments: payments.map(toPayment),
    adjustments: adjustments.map((a) => ({ id: a.id as string, amountCents: n(a.amount_cents), reason: a.reason as string, recordedBy: (a.recorded_by as string) ?? null, createdAt: ms(a.created_at) })),
    promises: promises.map((p) => ({ id: p.id as string, amountCents: n(p.amount_cents), promisedFor: p.promised_for as string, note: (p.note as string) ?? null, kept: Boolean(p.kept), createdAt: ms(p.created_at) })),
    notes: notes.map((x) => ({ id: x.id as string, body: x.body as string, recordedBy: (x.recorded_by as string) ?? null, createdAt: ms(x.created_at) })),
    events: events.map((e) => ({ id: Number(e.id), kind: e.kind as string, detail: (e.detail as string) ?? null, actor: (e.actor as string) ?? null, createdAt: ms(e.created_at) })),
  };
}

function toPayment(r: Row): Payment {
  return {
    id: r.id as string, receiptNo: Number(r.receipt_no), loanId: r.loan_id as string, amountCents: n(r.amount_cents), paidOn: r.paid_on as string,
    method: r.method as PayMethod, reference: (r.reference as string) ?? null, takenBy: r.taken_by as string, note: (r.note as string) ?? null,
    recordedBy: (r.recorded_by as string) ?? null, createdAt: ms(r.created_at),
    voidedAt: r.voided_at ? ms(r.voided_at) : null, voidedBy: (r.voided_by as string) ?? null, voidReason: (r.void_reason as string) ?? null,
  };
}

export async function receiptFor(loanId: string, paymentId: string, now = new Date()): Promise<{ detail: LoanDetail; payment: Payment; leftAfterCents: number } | null> {
  const detail = await getLoanDetail(loanId, now);
  const payment = detail?.payments.find((p) => p.id === paymentId);
  if (!detail || !payment) return null;
  // The tracked balance right after that payment: starting + adjustments (up to then) - payments up to and including this one.
  const sql = await readyDb();
  if (!sql) return null;
  const [r] = await sql`
    select (l.starting_cents
      + coalesce((select sum(amount_cents) from bhph_adjustments a where a.loan_id = l.id and a.created_at <= ${new Date(payment.createdAt)}), 0)
      - coalesce((select sum(amount_cents) from bhph_payments p where p.loan_id = l.id and p.voided_at is null and p.receipt_no <= ${payment.receiptNo}), 0)) as left_after
    from bhph_loans l where l.id = ${loanId}`;
  return { detail, payment, leftAfterCents: Math.max(0, n(r?.left_after)) };
}

export async function staffNames(): Promise<string[]> {
  const sql = await readyDb();
  if (!sql) return [];
  // The "Taken by" list is the sales team from the main AutoDash (add or remove a rep there and it changes here). If the team is empty, fall back to the old list.
  const team = await sql`select name from reps where active order by name`.catch(() => []);
  if (team.length) return team.map((r) => r.name as string);
  const rows = await sql`select name from bhph_staff where active order by name`;
  return rows.map((r) => r.name as string);
}

async function log(tx: Sql | TransactionSql, loanId: string, kind: string, detail: string | null, actor: string) {
  await tx`insert into bhph_events (loan_id, kind, detail, actor) values (${loanId}, ${kind}, ${detail}, ${actor})`;
}

export type NewLoan = {
  customerName: string; phone: string | null; email: string | null; vehicle: string; vin: string | null; vinEnding: string | null; stockNumber: string | null;
  contractDate: string | null; startingCents: number; balanceAsOf: string; paymentCents: number; frequency: Freq; semimonthlyDays: [number, number] | null;
  firstDue: string; behindAtStartCents: number; behindSince: string | null; officialSystem: string; officialAccount: string | null;
};

export async function createLoan(l: NewLoan, by: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  const id = await sql.begin(async (tx) => {
    const [row] = await tx`
      insert into bhph_loans (customer_name, phone, email, vehicle, vin, vin_ending, stock_number, contract_date, starting_cents, balance_as_of, payment_cents, frequency,
        semimonthly_days, first_due, behind_at_start_cents, behind_since, official_system, official_account, created_by)
      values (${l.customerName}, ${l.phone}, ${l.email}, ${l.vehicle}, ${l.vin}, ${l.vinEnding}, ${l.stockNumber}, ${l.contractDate}, ${l.startingCents}, ${l.balanceAsOf},
        ${l.paymentCents}, ${l.frequency}, ${l.semimonthlyDays}, ${l.firstDue}, ${l.behindAtStartCents}, ${l.behindSince}, ${l.officialSystem}, ${l.officialAccount}, ${by})
      returning id`;
    await log(tx, row.id as string, "added", `Added with ${dollars(l.startingCents)} owed, ${dollars(l.paymentCents)} payments`, by);
    return row.id as string;
  });
  return { ok: true, id };
}

export type PaymentInput = {
  loanId: string; amountCents: number; paidOn: string; method: PayMethod; reference: string | null; takenBy: string; note: string | null; requestId: string;
};

/**
 * Takes a payment. The loan row is locked first, so two people cannot overpay it at once, and a button pressed twice
 * (same requestId) gives back the first payment instead of recording a second.
 */
export async function recordPayment(p: PaymentInput, by: string, now = new Date()): Promise<{ ok: true; payment: Payment; again: boolean } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  const today = todayInTexas(now);
  return sql.begin(async (tx) => {
    const [loan] = await tx`select id, starting_cents, status from bhph_loans where id = ${p.loanId} for update`;
    if (!loan) return { ok: false as const, error: "That loan isn't there anymore. Refresh the page." };
    const [dup] = await tx`select id, receipt_no, loan_id, amount_cents, paid_on::text as paid_on, method, reference, taken_by, note, recorded_by, created_at, voided_at, voided_by, void_reason
      from bhph_payments where client_request_id = ${p.requestId}`;
    if (dup) return { ok: true as const, payment: toPayment(dup), again: true };
    if (loan.status !== "active" && loan.status !== "on_hold") return { ok: false as const, error: "This loan is closed, so it can't take a payment." };
    if (p.paidOn > today) return { ok: false as const, error: "The payment date can't be in the future." };
    const [t] = await tx`select
      (select coalesce(sum(amount_cents), 0) from bhph_adjustments where loan_id = ${p.loanId}) as adj,
      (select coalesce(sum(amount_cents), 0) from bhph_payments where loan_id = ${p.loanId} and voided_at is null) as paid`;
    const left = n(loan.starting_cents) + n(t.adj) - n(t.paid);
    if (p.amountCents > left) return { ok: false as const, error: `That's more than what is left to pay. Only ${dollars(Math.max(0, left))} is left.` };
    const [row] = await tx`
      insert into bhph_payments (loan_id, amount_cents, paid_on, method, reference, taken_by, note, client_request_id, recorded_by)
      values (${p.loanId}, ${p.amountCents}, ${p.paidOn}, ${p.method}, ${p.reference}, ${p.takenBy}, ${p.note}, ${p.requestId}, ${by})
      returning id, receipt_no, loan_id, amount_cents, paid_on::text as paid_on, method, reference, taken_by, note, recorded_by, created_at, voided_at, voided_by, void_reason`;
    await tx`update bhph_loans set urgent_at = null, urgent_reason = null where id = ${p.loanId} and urgent_at is not null`;
    await log(tx, p.loanId, "payment", `${dollars(p.amountCents)} ${p.method}, receipt ${row.receipt_no}, taken by ${p.takenBy}`, by);
    return { ok: true as const, payment: toPayment(row), again: false };
  });
}

export async function voidPayment(paymentId: string, reason: string, by: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [pay] = await tx`select p.id, p.loan_id, p.amount_cents, p.receipt_no, p.voided_at from bhph_payments p where p.id = ${paymentId}`;
    if (!pay) return { ok: false as const, error: "That payment isn't there anymore." };
    await tx`select 1 from bhph_loans where id = ${pay.loan_id} for update`;
    const upd = await tx`update bhph_payments set voided_at = now(), voided_by = ${by}, void_reason = ${reason} where id = ${paymentId} and voided_at is null returning id`;
    if (!upd.length) return { ok: false as const, error: "That payment was already voided." };
    await log(tx, pay.loan_id as string, "void", `Voided receipt ${pay.receipt_no} (${dollars(n(pay.amount_cents))}): ${reason}`, by);
    // A loan marked paid off that is no longer fully paid goes back to active.
    const [l] = await tx`select status from bhph_loans where id = ${pay.loan_id}`;
    if (l?.status === "paid_off") {
      await tx`update bhph_loans set status = 'active', status_note = null where id = ${pay.loan_id}`;
      await log(tx, pay.loan_id as string, "status", "Back to active because a payment was voided", by);
    }
    return { ok: true as const };
  });
}

export async function addAdjustment(loanId: string, amountCents: number, reason: string, by: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [l] = await tx`select starting_cents from bhph_loans where id = ${loanId} for update`;
    if (!l) return { ok: false as const, error: "That loan isn't there anymore." };
    const [t] = await tx`select
      (select coalesce(sum(amount_cents), 0) from bhph_adjustments where loan_id = ${loanId}) as adj,
      (select coalesce(sum(amount_cents), 0) from bhph_payments where loan_id = ${loanId} and voided_at is null) as paid`;
    const newTotal = n(l.starting_cents) + n(t.adj) + amountCents;
    if (newTotal < n(t.paid)) return { ok: false as const, error: "That would put the balance below what has already been paid." };
    await tx`insert into bhph_adjustments (loan_id, amount_cents, reason, recorded_by) values (${loanId}, ${amountCents}, ${reason}, ${by})`;
    await log(tx, loanId, "adjustment", `${amountCents > 0 ? "+" : ""}${dollars(amountCents)}: ${reason}`, by);
    return { ok: true as const };
  });
}

export async function addPromise(loanId: string, amountCents: number, promisedFor: string, note: string | null, by: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  const [l] = await sql`select 1 from bhph_loans where id = ${loanId}`;
  if (!l) return { ok: false, error: "That loan isn't there anymore." };
  await sql.begin(async (tx) => {
    await tx`insert into bhph_promises (loan_id, amount_cents, promised_for, note, recorded_by) values (${loanId}, ${amountCents}, ${promisedFor}, ${note}, ${by})`;
    await log(tx, loanId, "promise", `Promised ${dollars(amountCents)} by ${promisedFor}`, by);
  });
  return { ok: true };
}

export async function addNote(loanId: string, body: string, by: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  const [l] = await sql`select 1 from bhph_loans where id = ${loanId}`;
  if (!l) return { ok: false, error: "That loan isn't there anymore." };
  await sql.begin(async (tx) => {
    await tx`insert into bhph_notes (loan_id, body, recorded_by) values (${loanId}, ${body}, ${by})`;
    await log(tx, loanId, "note", "Added a note", by);
  });
  return { ok: true };
}

const STATE_LABEL: Record<LoanState, string> = { active: "Active", on_hold: "On hold", paid_off: "Paid off", repossessed: "Repossessed", closed: "Closed" };

/** Changes what kind of loan this is. "Paid off" only when nothing is left to pay. */
/** Fix a customer's name, phone or email. If the phone changed, the old number's sign-in is turned off (unless another account still uses it). */
export async function updateCustomer(loanId: string, c: { name: string; phone: string; email: string | null }, by: string): Promise<{ ok: true; phoneChanged: boolean; oldPhone: string | null } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [l] = await tx`select customer_name, phone, email from bhph_loans where id = ${loanId} for update`;
    if (!l) return { ok: false as const, error: "That loan isn't there anymore. Refresh the page." };
    await tx`update bhph_loans set customer_name = ${c.name}, phone = ${c.phone}, email = ${c.email} where id = ${loanId}`;
    const oldPhone = (l.phone as string) ?? null;
    const phoneChanged = oldPhone !== c.phone;
    if (phoneChanged && oldPhone) {
      const [other] = await tx`select 1 as x from bhph_loans where phone = ${oldPhone} and id <> ${loanId} limit 1`;
      if (!other) await tx`delete from bhph_portal_users where phone = ${oldPhone}`;
    }
    const changes = [l.customer_name !== c.name && "name", phoneChanged && "phone", (l.email ?? null) !== c.email && "email"].filter(Boolean).join(", ");
    if (changes) await log(tx, loanId, "customer", `Changed ${changes}${phoneChanged ? ` (phone ${oldPhone ?? "none"} to ${c.phone})` : ""}`, by);
    return { ok: true as const, phoneChanged, oldPhone };
  });
}

export async function setLoanState(loanId: string, to: LoanState, note: string | null, by: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await readyDb();
  if (!sql) return { ok: false, error: "This turns on when the database is connected." };
  return sql.begin(async (tx) => {
    const [l] = await tx`select status, starting_cents from bhph_loans where id = ${loanId} for update`;
    if (!l) return { ok: false as const, error: "That loan isn't there anymore." };
    if (l.status === to) return { ok: true as const };
    if (to === "paid_off") {
      const [t] = await tx`select
        (select coalesce(sum(amount_cents), 0) from bhph_adjustments where loan_id = ${loanId}) as adj,
        (select coalesce(sum(amount_cents), 0) from bhph_payments where loan_id = ${loanId} and voided_at is null) as paid`;
      if (n(l.starting_cents) + n(t.adj) - n(t.paid) > 0) return { ok: false as const, error: "There is still money left to pay, so this can't be marked paid off." };
    }
    await tx`update bhph_loans set status = ${to}, status_note = ${to === "active" || to === "paid_off" ? null : note} where id = ${loanId}`;
    await log(tx, loanId, "status", `${STATE_LABEL[l.status as LoanState]} to ${STATE_LABEL[to]}${note ? `: ${note}` : ""}`, by);
    return { ok: true as const };
  });
}

/** What the home boxes and the list tabs count. */
export function summarize(loans: Loan[], today: string) {
  const open = loans.filter((l) => l.state === "active" || l.state === "on_hold");
  const active = loans.filter((l) => l.state === "active");
  const late = active.filter((l) => l.money.daysLate > 0).sort((a, b) => b.money.daysLate - a.money.daysLate);
  const addDays = (d: string, k: number) => new Date(+new Date(`${d}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
  const week = addDays(today, 7);
  const dueToday = active.filter((l) => l.money.daysLate === 0 && l.money.next?.due === today);
  const dueWeek = active.filter((l) => l.money.daysLate === 0 && l.money.next && l.money.next.due >= today && l.money.next.due <= week);
  const unreleased = loans.filter((l) => l.state === "active" && l.money.leftCents === 0);
  const brokenPromises = active.filter((l) => l.promise && !l.promise.kept && l.promise.promisedFor < today);
  const urgent = open.filter((l) => l.urgent);
  return { open, active, late, dueToday, dueWeek, unreleased, brokenPromises, urgent };
}

export type ReportPaymentRow = { id: string; loanId: string; receiptNo: number; paidOn: string; customerName: string; vehicle: string; amountCents: number; method: string; reference: string | null; takenBy: string; voided: boolean; voidReason: string | null };

/** Every payment (voided ones are marked) with its day in the range. Used by the reports page and the CSV file. */
export async function paymentsBetween(from: string, to: string): Promise<ReportPaymentRow[]> {
  const sql = await readyDb();
  if (!sql) return [];
  const rows = await sql`select p.id, p.loan_id, p.receipt_no, p.paid_on::text as paid_on, l.customer_name, l.vehicle, p.amount_cents, p.method, p.reference, p.taken_by, p.voided_at, p.void_reason
    from bhph_payments p join bhph_loans l on l.id = p.loan_id
    where p.paid_on >= ${from} and p.paid_on <= ${to} order by p.paid_on desc, p.receipt_no desc`;
  return rows.map((r) => ({ id: r.id as string, loanId: r.loan_id as string, receiptNo: n(r.receipt_no), paidOn: r.paid_on as string, customerName: r.customer_name as string, vehicle: r.vehicle as string, amountCents: n(r.amount_cents),
    method: r.method as string, reference: (r.reference as string) ?? null, takenBy: r.taken_by as string, voided: Boolean(r.voided_at), voidReason: (r.void_reason as string) ?? null }));
}
