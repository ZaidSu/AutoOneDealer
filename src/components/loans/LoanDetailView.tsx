"use client";
// One loan: where it stands, the buttons staff use all day (Take payment, promise, note), and the tabs underneath.
// A payment is never edited or deleted here. A mistake is voided with a reason and stays on the list with a line through it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createPortalInviteAction, revokePortalAction } from "@/app/portal-actions";
import {
  addNoteAction, addPromiseAction, adjustBalanceAction, clearUrgentAction, editCustomerAction, removeAutopayStaffAction, setLoanStateAction, voidPaymentAction,
} from "@/app/bhph-actions";
import Badge from "@/components/fin/Badge";
import Icon from "@/components/fin/Icon";
import { Progress } from "@/components/fin/charts";
import RecordPaymentSheet from "@/components/fin/RecordPaymentSheet";
import { FREQUENCIES, type ScheduleRow } from "@/lib/bhph/loan-math";
import { dayShort, dayText, dollars } from "@/lib/bhph/money";
import type { LoanDetail } from "@/lib/bhph/store";
import type { AutopayInfo } from "@/lib/bhph/autopay-store";

type Panel = "promise" | "note" | "adjust" | "state" | "portal" | "customer" | "autopay" | null;
type Tab = "overview" | "payments" | "schedule" | "customer" | "vehicle" | "notes" | "history";
const METHODS = [["cash", "Cash"], ["check", "Check"], ["card", "Card (taken elsewhere)"], ["transfer", "Transfer"], ["other", "Other"]] as const;
const METHOD_WORD: Record<string, string> = { cash: "cash", check: "check", card: "card", transfer: "transfer", other: "other" };

function when(ms: number) {
  return new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });
}

export default function LoanDetailView({ autopay, detail, schedule, staff, today, openPay, portalNote }: { detail: LoanDetail; schedule: ScheduleRow[]; staff: string[]; today: string; autopay: AutopayInfo | null; openPay: boolean; portalNote?: "sent" | "failed" }) {
  const { loan } = detail;
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  const [paying, setPaying] = useState(openPay);
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [flash, setFlash] = useState<string | null>(portalNote === "sent" ? "Account added. A text with a link to create a password was sent to the customer." : null);
  const isOpen = loan.state === "active" || loan.state === "on_hold";
  const done = (message?: string) => { setFlash(message ?? null); setPanel(null); router.refresh(); };
  const financed = loan.startingCents + loan.adjustmentCents;
  const pct = financed > 0 ? (loan.paidCents / financed) * 100 : 0;
  const first = schedule.find((r) => r.state !== "paid");

  const tabs: [Tab, string][] = [["overview", "Overview"], ["payments", "Payment History"], ["schedule", "Payment Schedule"], ["customer", "Customer Information"], ["vehicle", "Vehicle Information"], ["notes", "Notes"], ["history", "Activity"]];
  const MORE: [Panel, string][] = [["promise", "Add promise to pay"], ["note", "Add note"], ["adjust", "Fix balance"], ["state", "Hold or close account"], ["customer", "Edit customer info"], ["autopay", "Autopay"], ["portal", "Customer sign-in"]];

  return (
    <div className="space-y-5">
      <p className="text-sm"><Link href="/loans" className="inline-flex items-center gap-1 font-medium text-[var(--f-muted)] hover:text-[var(--f-ink)]"><Icon name="chevron" className="size-4 rotate-180" />Financing Accounts</Link></p>

      <section className="f-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3"><h1 className="page-title !text-[1.65rem]">{loan.customerName}</h1><Badge tone={loan.tone}>{loan.word}</Badge></div>
            <p className="mt-1 text-[var(--f-muted)]"><span className="num font-medium text-[var(--f-ink)]">{loan.accountNo}</span> · {loan.vehicle}</p>
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#475467]">
              {loan.phone && <a className="inline-flex items-center gap-1.5 hover:text-[var(--f-ink)]" href={`tel:${loan.phone}`}><Icon name="phone" className="size-4" />{loan.phone.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}</a>}
              {loan.email && <a className="inline-flex items-center gap-1.5 hover:text-[var(--f-ink)]" href={`mailto:${loan.email}`}><Icon name="mail" className="size-4" />{loan.email}</a>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a href={`/api/bhph/preview?a=${loan.id}`} target="_blank" rel="noopener" className="btn !h-10">View as customer</a>
            {isOpen && <button type="button" className="btn btn-primary !h-10" onClick={() => setPaying(true)}><Icon name="payments" className="size-4" />Record Payment</button>}
            <div className="relative">
              <button type="button" className="btn !h-10" aria-expanded={more} aria-haspopup="menu" onClick={() => setMore((v) => !v)}>More Actions<Icon name="chevronDown" className="size-4" /></button>
              {more && (
                <div role="menu" className="absolute right-0 top-12 z-30 w-60 overflow-hidden rounded-xl border border-[var(--f-line)] bg-white py-1 shadow-[0_12px_32px_-8px_rgba(16,24,40,0.2)]">
                  {MORE.filter(([p]) => isOpen || p === "note" || p === "state").map(([p, label]) => <button key={label} role="menuitem" type="button" className="block w-full px-4 py-2 text-left text-sm hover:bg-[#f9fafb]" onClick={() => { setPanel(p); setMore(false); }}>{label}</button>)}
                </div>
              )}
            </div>
          </div>
        </div>
        {loan.urgent && isOpen && <UrgentBanner loanId={loan.id} reason={loan.urgent.reason} onDone={done} />}
        {isOpen && <p className="mt-3 text-[13px]">{autopay ? <span className="font-medium text-[var(--f-green)]">Autopay on: {autopay.mainLabel}{autopay.backupLabel ? `, backup ${autopay.backupLabel}` : ""}</span> : <span className="text-[var(--f-muted)]">No autopay set up yet. The customer sets it up in their account.</span>}</p>}
        {(loan.state === "on_hold" || loan.state === "closed" || loan.state === "repossessed") && loan.stateNote && <p className="mt-4 rounded-lg bg-[#f6f7f9] px-3 py-2 text-sm">Why: {loan.stateNote}</p>}
        {portalNote === "failed" && <p role="alert" className="mt-4 rounded-lg bg-[var(--f-amber-soft)] px-3 py-2 text-sm font-medium text-[#7a2e0e]">Account added, but the text with the password link did not go out. Open More Actions, then Customer sign-in, to make a link and send it another way.</p>}
        {flash && <p role="status" className="mt-4 rounded-lg bg-[var(--f-green-soft)] px-3 py-2 text-sm font-medium text-[var(--f-green)]">{flash}</p>}

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[var(--f-line)] pt-5 md:grid-cols-3 xl:grid-cols-6">
          {([["Financed amount", dollars(financed)], ["Outstanding balance", dollars(loan.money.leftCents)], ["Total paid", dollars(loan.paidCents)],
            ["Past due", loan.money.lateCents ? dollars(loan.money.lateCents) : "$0.00"], ["Next installment", loan.money.next ? dollars(loan.money.next.cents) : "None"], ["Next due date", loan.money.next ? dayText(loan.money.next.due) : "None"]] as [string, string][]).map(([k, v], i) => (
            <div key={k}><dt className="text-[13px] text-[var(--f-muted)]">{k}</dt><dd className={`num mt-0.5 text-[19px] font-semibold tracking-tight ${i === 3 && loan.money.lateCents ? "text-[var(--f-red-text)]" : ""}`}>{v}</dd></div>
          ))}
        </dl>
        <div className="mt-5">
          <div className="mb-1.5 flex justify-between text-[13px] text-[var(--f-muted)]"><span>Repayment progress</span><span className="num">{Math.round(pct)}% paid</span></div>
          <Progress pct={pct} label="Repayment progress" />
        </div>
        {loan.promise && (
          <p className={`mt-4 text-sm ${!loan.promise.kept && loan.promise.promisedFor < today ? "font-semibold text-[var(--f-red-text)]" : "text-[var(--f-muted)]"}`}>
            Promise to pay {dollars(loan.promise.amountCents)} by {dayShort(loan.promise.promisedFor)}{loan.promise.kept ? " · a payment came in" : loan.promise.promisedFor < today ? " · no payment since" : ""}
          </p>
        )}
      </section>

      {panel && (
        <div id="take-payment" className="f-card p-5">
          {panel === "promise" && <PromiseForm loanId={loan.id} today={today} onDone={done} />}
          {panel === "note" && <NoteForm loanId={loan.id} onDone={done} />}
          {panel === "adjust" && <AdjustForm detail={detail} onDone={done} />}
          {panel === "state" && <StateForm detail={detail} onDone={done} />}
          {panel === "customer" && <EditCustomer loan={loan} onDone={done} />}
          {panel === "autopay" && <AutopayPanel loanId={loan.id} autopay={autopay} onDone={done} />}
          {panel === "portal" && <PortalAccess loan={loan} onDone={() => setPanel(null)} />}
        </div>
      )}

      <div role="tablist" aria-label="Account sections" className="f-tabs overflow-x-auto">
        {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className="whitespace-nowrap">{label}</button>)}
      </div>

      <div className="f-card overflow-x-auto">
        {tab === "overview" && (
          <div className="grid gap-px bg-[var(--f-line)] lg:grid-cols-2">
            <div className="bg-white p-5"><h2 className="section-title mb-3">Financing terms</h2><Terms detail={detail} /></div>
            <div className="bg-white p-5"><h2 className="section-title mb-3">Next payment</h2>
              {first ? <p className="text-sm"><span className="num text-2xl font-semibold">{dollars(first.cents - first.paidCents)}</span><span className="ml-2 text-[var(--f-muted)]">{first.state === "late" ? "overdue since" : "due"} {dayText(first.due)}</span></p> : <p className="text-[var(--f-muted)]">Nothing left to pay.</p>}
              <h2 className="section-title mb-2 mt-6">Recent payments</h2>
              {detail.payments.length === 0 ? <p className="text-sm text-[var(--f-muted)]">No payments recorded yet.</p> : (
                <ul className="divide-y divide-[var(--f-line)] text-sm">{detail.payments.slice(0, 4).map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2"><span className={p.voidedAt ? "text-[var(--f-muted)] line-through" : ""}>{dayShort(p.paidOn)} · <span className="capitalize">{p.method}</span></span><span className={`num font-medium ${p.voidedAt ? "text-[var(--f-muted)] line-through" : ""}`}>{dollars(p.amountCents)}</span></li>
                ))}</ul>
              )}
            </div>
          </div>
        )}
        {tab === "payments" && <Payments detail={detail} onChange={done} />}
        {tab === "schedule" && <Schedule rows={schedule} />}
        {tab === "customer" && <Defs rows={[["Name", loan.customerName], ["Phone", loan.phone ?? "Not entered"], ["Email", loan.email ?? "Not entered"]] } />}
        {tab === "vehicle" && <Defs rows={[["Vehicle", loan.vehicle], ["VIN", loan.vin ?? (loan.vinEnding ? `Ends ${loan.vinEnding}` : "Not entered")], ["Stock number", loan.stockNumber ?? "Not entered"], ["Contract date", loan.contractDate ? dayText(loan.contractDate) : "Not entered"]]} />}
        {tab === "notes" && <NotesAndPromises detail={detail} />}
        {tab === "history" && <History detail={detail} />}
      </div>

      <p className="text-[13px] text-[var(--f-muted)]">If a balance is ever wrong, use More Actions, Fix balance, and say why. It stays in the history.</p>

      <RecordPaymentSheet open={paying} onClose={() => setPaying(false)} onDone={() => router.refresh()} staff={staff} today={today} initialId={loan.id}
        accounts={[{ id: loan.id, name: loan.customerName, accountNo: loan.accountNo, vehicle: loan.vehicle, leftCents: loan.money.leftCents, nextCents: loan.money.next?.cents ?? null, lateCents: loan.money.lateCents }]} />
    </div>
  );
}

function UrgentBanner({ loanId, reason, onDone }: { loanId: string; reason: string | null; onDone: (m?: string) => void }) {
  const [pending, start] = useTransition();
  return (
    <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#fda29b] bg-[#fef3f2] px-4 py-3">
      <p className="text-sm font-semibold text-[#b42318]"><span className="mr-2 rounded-full bg-[#d92d20] px-2 py-0.5 text-[11px] font-bold uppercase text-white">Urgent</span>{reason ?? "Autopay failed. Contact the customer."}</p>
      <button type="button" className="btn btn-sm" disabled={pending} onClick={() => start(async () => { const r = await clearUrgentAction(loanId); onDone(r.ok ? r.message : undefined); })}>I contacted them</button>
    </div>
  );
}

function EditCustomer({ loan, onDone }: { loan: LoanDetail["loan"]; onDone: (m?: string) => void }) {
  const [name, setName] = useState(loan.customerName);
  const [phone, setPhone] = useState(loan.phone ?? "");
  const [email, setEmail] = useState(loan.email ?? "");
  const [send, setSend] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const phoneChanged = phone.replace(/\D/g, "").replace(/^1(\d{10})$/, "$1") !== (loan.phone ?? "");
  const save = () => start(async () => { setErr(null); const r = await editCustomerAction(loan.id, { name, phone, email, sendLink: send }); if (r.ok) onDone(r.message); else setErr(r.error); });
  return (
    <div>
      <h2 className="section-title">Edit customer info</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="field">Name<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Phone<input className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="field">Email (optional)<input className="input" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      </div>
      {phoneChanged && (
        <div className="mt-3 rounded-lg bg-[var(--f-amber-soft)] px-3 py-2 text-sm text-[#7a2e0e]">
          <p className="font-medium">The phone number is changing. The old number&apos;s sign-in will be turned off.</p>
          <label className="mt-1 flex items-center gap-2"><input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} />Text the new number a link to create a password</label>
        </div>
      )}
      <Err text={err} />
      <div className="mt-3 flex gap-2"><button type="button" className="btn btn-primary" disabled={pending} onClick={save}>{pending ? "Saving..." : "Save"}</button><button type="button" className="btn btn-ghost" onClick={() => onDone()}>Cancel</button></div>
    </div>
  );
}

function AutopayPanel({ loanId, autopay, onDone }: { loanId: string; autopay: AutopayInfo | null; onDone: (m?: string) => void }) {
  const [pending, start] = useTransition();
  return (
    <div>
      <h2 className="section-title">Autopay</h2>
      {autopay ? (
        <>
          <p className="mt-1 text-sm text-muted">Main: {autopay.mainLabel}. {autopay.backupLabel ? `Backup: ${autopay.backupLabel}.` : "No backup card."} It is charged at 9 AM on the due date. We never see the card number.</p>
          <div className="mt-3 flex gap-2"><button type="button" className="btn" disabled={pending} onClick={() => start(async () => { const r = await removeAutopayStaffAction(loanId); onDone(r.ok ? r.message : undefined); })}>Turn off autopay</button><button type="button" className="btn btn-ghost" onClick={() => onDone()}>Close</button></div>
        </>
      ) : (
        <><p className="mt-1 text-sm text-muted">Not set up. The customer turns it on in their own account (Autopay), so they enter their card themselves and agree to the terms.</p><button type="button" className="btn btn-ghost mt-3" onClick={() => onDone()}>Close</button></>
      )}
    </div>
  );
}

function PortalAccess({ loan, onDone }: { loan: LoanDetail["loan"]; onDone: () => void }) {
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const first = loan.customerName.split(" ")[0];
  const text = link ? `Hi ${first}, this is Auto One Motors. Use this link to set up your account and see your balance and payments: ${link}` : "";
  const make = () => start(async () => { const r = await createPortalInviteAction(loan.id); if (r.ok && r.url) { setLink(r.url); setMsg({ ok: true, text: r.message ?? "" }); } else if (!r.ok) setMsg({ ok: false, text: r.error }); });
  const off = () => start(async () => { const r = await revokePortalAction(loan.id); setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "") : r.error }); if (r.ok) setLink(null); });
  return (
    <div>
      <h2 className="section-title">Customer sign-in</h2>
      <p className="mt-1 text-sm text-muted">Gives {loan.customerName} a sign-in at pay.autoonemotorstx.com with the phone number on this account. Make a link, send it to them, and they pick their own password. The link works once, for 7 days. Making a new one lets them reset a forgotten password.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={pending} onClick={make}>{link ? "Make a new link" : "Make sign-in link"}</button>
        <button type="button" className="btn" disabled={pending} onClick={off}>Turn off sign-in</button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>Close</button>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 rounded-lg px-3 py-2 text-sm font-medium ${msg.ok ? "bg-[var(--f-green-soft)] text-[var(--f-green)]" : "bg-[var(--f-red-soft)] text-[var(--f-red-text)]"}`}>{msg.text}</p>}
      {link && (
        <div className="mt-3 space-y-2">
          <input readOnly className="input" value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Sign-in link" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(link)}>Copy link</button>
            <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(text)}>Copy text message</button>
            {loan.phone && <a className="btn btn-sm" href={`sms:${loan.phone}?&body=${encodeURIComponent(text)}`}>Open in Messages</a>}
          </div>
        </div>
      )}
    </div>
  );
}

function Defs({ rows }: { rows: [string, string][] }) {
  return <dl className="divide-y divide-[var(--f-line)]">{rows.map(([k, v]) => <div key={k} className="flex flex-wrap gap-x-4 px-5 py-3 text-sm"><dt className="w-48 text-[var(--f-muted)]">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>;
}

function Terms({ detail }: { detail: LoanDetail }) {
  const l = detail.loan;
  const freq = FREQUENCIES.find((f) => f.value === l.frequency)?.label ?? l.frequency;
  const rows: [string, string][] = [
    ["Payment", `${dollars(l.paymentCents)}, ${freq.toLowerCase()}${l.semimonthlyDays ? ` (the ${l.semimonthlyDays[0]}th and ${l.semimonthlyDays[1]}th)` : ""}`],
    ["First payment expected", dayText(l.firstDue)],
    ["Owed when added", `${dollars(l.startingCents)} as of ${dayText(l.balanceAsOf)}`],
    ["Balance changes", l.adjustmentCents ? `${l.adjustmentCents > 0 ? "+" : ""}${dollars(l.adjustmentCents)}` : "None"],
    ["Behind when added", l.behindAtStartCents ? `${dollars(l.behindAtStartCents)} since ${dayText(l.behindSince)}` : "Not behind"],
  ];
  return <dl className="space-y-2 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-[var(--f-muted)]">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>;
}

function Err({ text }: { text: string | null }) {
  return text ? <p role="alert" className="mt-3 rounded-lg bg-signal-soft px-3 py-2 font-medium text-signal-dark">{text}</p> : null;
}

function PromiseForm({ loanId, today, onDone }: { loanId: string; today: string; onDone: (m?: string) => void }) {
  const [f, setF] = useState({ amount: "", day: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addPromiseAction(loanId, f.amount, f.day, f.note); if (r.ok) onDone("Promise saved."); else setError(r.error); }); }}>
      <h2 className="section-title">Promise to pay</h2>
      <p className="mt-1 text-sm text-muted">A promise never changes how late someone is. It turns red the day after if no payment came in.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="field">Amount ($)<input className="input" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} inputMode="decimal" required autoComplete="off" /></label>
        <label className="field">By this day<input type="date" className="input" min={today} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} required /></label>
        <label className="field">Note (optional)<input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} autoComplete="off" /></label>
      </div>
      <Err text={error} />
      <button type="submit" className="btn btn-primary mt-4" disabled={pending}>{pending ? "Saving..." : "Save promise"}</button>
    </form>
  );
}

function NoteForm({ loanId, onDone }: { loanId: string; onDone: (m?: string) => void }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addNoteAction(loanId, body); if (r.ok) onDone("Note saved."); else setError(r.error); }); }}>
      <h2 className="section-title">Add note</h2>
      <p className="mt-1 text-sm text-muted">Write what was agreed. Don&apos;t type card, bank or ID numbers.</p>
      <textarea className="input mt-3" rows={3} value={body} onChange={(e) => setBody(e.target.value)} required />
      <Err text={error} />
      <button type="submit" className="btn btn-primary mt-3" disabled={pending}>{pending ? "Saving..." : "Save note"}</button>
    </form>
  );
}

function AdjustForm({ detail, onDone }: { detail: LoanDetail; onDone: (m?: string) => void }) {
  const [f, setF] = useState({ amount: "", dir: "down" as "up" | "down", reason: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await adjustBalanceAction(detail.loan.id, f.amount, f.dir, f.reason); if (r.ok) onDone("Balance adjusted."); else setError(r.error); }); }}>
      <h2 className="section-title">Fix balance</h2>
      <p className="mt-1 text-sm text-muted">Nothing is added to the balance on its own. If the balance is wrong, change it here and say why. It stays in the history.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="field">Change<select className="input" value={f.dir} onChange={(e) => setF({ ...f, dir: e.target.value as "up" | "down" })}><option value="down">Lower what is owed</option><option value="up">Raise what is owed</option></select></label>
        <label className="field">By ($)<input className="input" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} inputMode="decimal" required autoComplete="off" /></label>
        <label className="field">Why<input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} required autoComplete="off" /></label>
      </div>
      <Err text={error} />
      <button type="submit" className="btn btn-primary mt-3" disabled={pending}>{pending ? "Saving..." : "Save change"}</button>
    </form>
  );
}

function StateForm({ detail, onDone }: { detail: LoanDetail; onDone: (m?: string) => void }) {
  const { loan } = detail;
  const options: [string, string][] = [];
  if (loan.state !== "active") options.push(["active", "Back to active"]);
  if (loan.state === "active") options.push(["on_hold", "Put on hold (dispute, bankruptcy, insurance claim)"]);
  if (loan.state === "active" && loan.money.leftCents === 0) options.push(["paid_off", "Mark paid off"]);
  if (loan.state !== "closed") options.push(["closed", "Close it (another reason)"]);
  if (loan.state !== "repossessed") options.push(["repossessed", "Repossessed (decided outside the hub)"]);
  const [to, setTo] = useState(options[0]?.[0] ?? "active");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const needsWhy = to === "on_hold" || to === "closed" || to === "repossessed";
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await setLoanStateAction(loan.id, to, note); if (r.ok) onDone("Saved."); else setError(r.error); }); }}>
      <h2 className="section-title">Hold or close</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="field">Change this loan to<select className="input" value={to} onChange={(e) => setTo(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {needsWhy && <label className="field">Why<input className="input" value={note} onChange={(e) => setNote(e.target.value)} required autoComplete="off" /></label>}
      </div>
      {to === "paid_off" && <p className="mt-3 text-sm text-muted">Before closing: the last payment has cleared and the balance is $0.</p>}
      <Err text={error} />
      <button type="submit" className="btn btn-primary mt-3" disabled={pending}>{pending ? "Saving..." : "Save"}</button>
    </form>
  );
}

function Payments({ detail, onChange }: { detail: LoanDetail; onChange: (m?: string) => void }) {
  const [voiding, setVoiding] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (detail.payments.length === 0) return <p className="p-5 text-muted">No payments recorded yet.</p>;
  return (
    <div>
      <Err text={error} />
      <ul className="divide-y divide-line">
        {detail.payments.map((p) => (
          <li key={p.id} className="px-4 py-3">
            <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${p.voidedAt ? "text-muted line-through decoration-muted/60" : ""}`}>
              <span className="w-24 font-medium">{dayShort(p.paidOn)}</span>
              <span className="w-28 font-semibold tabular-nums">{dollars(p.amountCents)}</span>
              <span className="w-28 capitalize">{p.method}{p.reference ? ` ${p.reference}` : ""}</span>
              <span className="text-sm">Receipt {p.receiptNo} · taken by {p.takenBy}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {p.voidedAt ? <span className="text-sm font-semibold text-signal-dark">VOID: {p.voidReason} ({when(p.voidedAt)})</span> : (
                <>
                  <Link className="btn btn-sm" href={`/loans/${p.loanId}/receipt/${p.id}`}>Print receipt</Link>
                  {voiding === p.id ? (
                    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await voidPaymentAction(p.id, why); if (r.ok) { setVoiding(null); setWhy(""); onChange("Payment voided. Enter the right one if needed."); } else setError(r.error); }); }}>
                      <input className="input !mt-0 !h-8 w-64" placeholder="Why is it being voided?" value={why} onChange={(e) => setWhy(e.target.value)} autoFocus required />
                      <button type="submit" className="btn btn-sm btn-red" disabled={pending}>Void it</button>
                      <button type="button" className="btn btn-sm" onClick={() => setVoiding(null)}>Cancel</button>
                    </form>
                  ) : <button type="button" className="btn btn-sm" onClick={() => { setVoiding(p.id); setError(null); }}>Void</button>}
                </>
              )}
              {p.note && <span className="text-sm text-muted">{p.note}</span>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SCHEDULE_WORD: Record<ScheduleRow["state"], string> = { paid: "Paid", part: "Part paid", late: "Late", due: "Due today", upcoming: "Coming up" };
function Schedule({ rows }: { rows: ScheduleRow[] }) {
  if (rows.length === 0) return <p className="p-5 text-muted">Nothing left on the schedule.</p>;
  return (
    <table className="w-full min-w-[420px] text-left text-[15px]">
      <thead className="border-b border-line text-sm text-muted"><tr><th className="px-4 py-2.5 font-semibold">Due</th><th className="px-4 py-2.5 font-semibold">Amount</th><th className="px-4 py-2.5 font-semibold">Paid so far</th><th className="px-4 py-2.5 font-semibold">Status</th></tr></thead>
      <tbody className="divide-y divide-line">
        {rows.map((r, i) => (
          <tr key={`${r.due}-${i}`}>
            <td className="px-4 py-2.5">{dayText(r.due)}</td>
            <td className="px-4 py-2.5 tabular-nums">{dollars(r.cents)}</td>
            <td className="px-4 py-2.5 tabular-nums">{dollars(r.paidCents)}</td>
            <td className={`px-4 py-2.5 font-medium ${r.state === "late" ? "text-signal-dark" : r.state === "paid" ? "text-go" : ""}`}>{SCHEDULE_WORD[r.state]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NotesAndPromises({ detail }: { detail: LoanDetail }) {
  if (detail.notes.length === 0 && detail.promises.length === 0) return <p className="p-5 text-muted">No notes or promises yet.</p>;
  return (
    <ul className="divide-y divide-line">
      {detail.promises.map((p) => (
        <li key={p.id} className="px-4 py-3 text-[15px]">
          <span className="font-semibold">Promise:</span> {dollars(p.amountCents)} by {dayText(p.promisedFor)}{p.note ? ` — ${p.note}` : ""}
          <span className="ml-2 text-sm text-muted">{when(p.createdAt)}{p.kept ? " · a payment came in" : p.promisedFor < new Date().toISOString().slice(0, 10) ? " · no payment since" : ""}</span>
        </li>
      ))}
      {detail.notes.map((n) => (
        <li key={n.id} className="px-4 py-3 text-[15px]"><p className="whitespace-pre-wrap">{n.body}</p><p className="mt-0.5 text-sm text-muted">{n.recordedBy} · {when(n.createdAt)}</p></li>
      ))}
    </ul>
  );
}

function History({ detail }: { detail: LoanDetail }) {
  if (detail.events.length === 0) return <p className="p-5 text-muted">No history yet.</p>;
  return (
    <ul className="divide-y divide-line">
      {detail.events.map((e) => (
        <li key={e.id} className="px-4 py-2.5 text-[15px]">{e.detail ?? e.kind}<span className="block text-sm text-muted">{e.actor} · {when(e.createdAt)}</span></li>
      ))}
      {detail.adjustments.length > 0 && <li className="px-4 py-2.5 text-sm text-muted">Balance changes so far: {detail.adjustments.map((a) => `${a.amountCents > 0 ? "+" : ""}${dollars(a.amountCents)} (${a.reason})`).join("; ")}</li>}
    </ul>
  );
}

function Details({ detail }: { detail: LoanDetail }) {
  const l = detail.loan;
  const freq = FREQUENCIES.find((f) => f.value === l.frequency)?.label ?? l.frequency;
  const rows: [string, string][] = [
    ["Owed when added", `${dollars(l.startingCents)} as of ${dayText(l.balanceAsOf)}`],
    ["Balance changes", l.adjustmentCents ? `${l.adjustmentCents > 0 ? "+" : ""}${dollars(l.adjustmentCents)}` : "None"],
    ["Payment", `${dollars(l.paymentCents)}, ${freq.toLowerCase()}${l.semimonthlyDays ? ` (the ${l.semimonthlyDays[0]}th and ${l.semimonthlyDays[1]}th)` : ""}`],
    ["First payment expected", dayText(l.firstDue)],
    ["Behind when added", l.behindAtStartCents ? `${dollars(l.behindAtStartCents)} since ${dayText(l.behindSince)}` : "Not behind"],
    ["Contract date", l.contractDate ? dayText(l.contractDate) : "Not entered"],
    ["VIN", l.vin ?? (l.vinEnding ? `Ends ${l.vinEnding}` : "Not entered")],
    ["Email", l.email ?? "Not entered"],
  ];
  return <dl className="divide-y divide-line">{rows.map(([k, v]) => <div key={k} className="flex flex-wrap gap-x-4 px-4 py-2.5 text-[15px]"><dt className="w-52 text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>;
}
