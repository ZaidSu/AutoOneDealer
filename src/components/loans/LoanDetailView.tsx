"use client";
// One loan: where it stands, the buttons staff use all day (Take payment, promise, note), and the tabs underneath.
// A payment is never edited or deleted here. A mistake is voided with a reason and stays on the list with a line through it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  addNoteAction, addPromiseAction, adjustBalanceAction, setLoanStateAction, takePaymentAction, voidPaymentAction,
} from "@/app/bhph-actions";
import ToneChip from "./ToneChip";
import { FREQUENCIES, type ScheduleRow } from "@/lib/bhph/loan-math";
import { dayShort, dayText, dollars } from "@/lib/bhph/money";
import type { LoanDetail } from "@/lib/bhph/store";

type Panel = "pay" | "promise" | "note" | "adjust" | "state" | null;
type Tab = "payments" | "schedule" | "notes" | "history" | "details";
const METHODS = [["cash", "Cash"], ["check", "Check"], ["card", "Card (taken elsewhere)"], ["transfer", "Transfer"], ["other", "Other"]] as const;
const METHOD_WORD: Record<string, string> = { cash: "cash", check: "check", card: "card", transfer: "transfer", other: "other" };

function when(ms: number) {
  return new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });
}

export default function LoanDetailView({ detail, schedule, staff, today, openPay }: { detail: LoanDetail; schedule: ScheduleRow[]; staff: string[]; today: string; openPay: boolean }) {
  const { loan } = detail;
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(openPay ? "pay" : null);
  const [tab, setTab] = useState<Tab>("payments");
  const [flash, setFlash] = useState<string | null>(null);
  const isOpen = loan.state === "active" || loan.state === "on_hold";
  const done = (message?: string) => { setFlash(message ?? null); setPanel(null); router.refresh(); };

  useEffect(() => { if (openPay) document.getElementById("take-payment")?.scrollIntoView({ block: "center" }); }, [openPay]);

  return (
    <div className="max-w-4xl">
      <div className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="page-title">{loan.customerName}</h1>
            <p className="mt-1 text-muted">
              {loan.vehicle}{loan.vinEnding ? `, VIN ends ${loan.vinEnding}` : ""}{loan.stockNumber ? `, stock ${loan.stockNumber}` : ""}
            </p>
            {loan.phone && <p className="mt-1"><a className="font-semibold text-azure underline" href={`tel:${loan.phone}`}>{loan.phone.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}</a></p>}
          </div>
          <ToneChip tone={loan.tone} big>{loan.word}</ToneChip>
        </div>
        {loan.state === "on_hold" || loan.state === "closed" || loan.state === "repossessed" ? (
          loan.stateNote && <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-[15px] ring-1 ring-line">Why: {loan.stateNote}</p>
        ) : null}

        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-paper p-4"><dt className="text-sm text-muted">Behind</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{dollars(loan.money.lateCents)}</dd></div>
          <div className="rounded-xl bg-paper p-4"><dt className="text-sm text-muted">Next payment</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{loan.money.next ? dollars(loan.money.next.cents) : "None"}</dd>{loan.money.next && <p className="text-sm text-muted">{dayText(loan.money.next.due)}</p>}</div>
          <div className="rounded-xl bg-paper p-4"><dt className="text-sm text-muted">Left to pay</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{dollars(loan.money.leftCents)}</dd></div>
        </dl>

        {loan.promise && (
          <p className={`mt-3 text-[15px] ${!loan.promise.kept && loan.promise.promisedFor < today ? "font-semibold text-signal-dark" : "text-muted"}`}>
            Promised {dollars(loan.promise.amountCents)} by {dayShort(loan.promise.promisedFor)}
            {loan.promise.kept ? " · a payment came in" : loan.promise.promisedFor < today ? " · no payment since" : ""}
          </p>
        )}

        {flash && <p role="status" className="mt-3 rounded-lg bg-go-soft px-3 py-2 font-medium text-go">{flash}</p>}

        <div className="mt-5 flex flex-wrap gap-2">
          {isOpen && <button type="button" className="btn btn-primary" onClick={() => setPanel(panel === "pay" ? null : "pay")}>Take payment</button>}
          {isOpen && <button type="button" className="btn" onClick={() => setPanel(panel === "promise" ? null : "promise")}>Add promise</button>}
          <button type="button" className="btn" onClick={() => setPanel(panel === "note" ? null : "note")}>Add note</button>
          <button type="button" className="btn" onClick={() => setPanel(panel === "adjust" ? null : "adjust")}>Fix balance</button>
          <button type="button" className="btn" onClick={() => setPanel(panel === "state" ? null : "state")}>Hold or close</button>
        </div>
      </div>

      {panel && (
        <div id="take-payment" className="panel mt-4 p-5">
          {panel === "pay" && <TakePayment detail={detail} staff={staff} today={today} onDone={done} />}
          {panel === "promise" && <PromiseForm loanId={loan.id} today={today} onDone={done} />}
          {panel === "note" && <NoteForm loanId={loan.id} onDone={done} />}
          {panel === "adjust" && <AdjustForm detail={detail} onDone={done} />}
          {panel === "state" && <StateForm detail={detail} onDone={done} />}
        </div>
      )}

      <div role="tablist" aria-label="Loan details" className="mt-6 flex flex-wrap gap-2">
        {([["payments", "Payments"], ["schedule", "Schedule"], ["notes", "Notes and promises"], ["history", "History"], ["details", "Details"]] as [Tab, string][]).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`btn ${tab === id ? "btn-primary" : ""}`}>{label}</button>
        ))}
      </div>

      <div className="panel mt-3 overflow-x-auto">
        {tab === "payments" && <Payments detail={detail} onChange={done} />}
        {tab === "schedule" && <Schedule rows={schedule} />}
        {tab === "notes" && <NotesAndPromises detail={detail} />}
        {tab === "history" && <History detail={detail} />}
        {tab === "details" && <Details detail={detail} />}
      </div>

      <p className="mt-4 text-sm text-muted">
        Tracked balance. The official balance is in {loan.officialSystem}{loan.officialAccount ? ` (account ${loan.officialAccount})` : ""}. If the two ever differ, use Fix balance and say why.
      </p>
    </div>
  );
}

function Err({ text }: { text: string | null }) {
  return text ? <p role="alert" className="mt-3 rounded-lg bg-signal-soft px-3 py-2 font-medium text-signal-dark">{text}</p> : null;
}

function TakePayment({ detail, staff, today, onDone }: { detail: LoanDetail; staff: string[]; today: string; onDone: (m?: string) => void }) {
  const { loan } = detail;
  // One id per form, made when it opens. Pressing the button twice sends the same id, so only one payment is recorded.
  const [requestId] = useState(() => crypto.randomUUID());
  const [f, setF] = useState({ amount: "", paidOn: today, method: "cash", reference: "", takenBy: staff[0] ?? "Other", otherName: "", note: "" });
  const [confirming, setConfirming] = useState(false);
  const [oldOk, setOldOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ paymentId: string; receiptNo: number } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setConfirming(false); };
  const daysBack = Math.round((+new Date(`${today}T00:00:00Z`) - +new Date(`${f.paidOn || today}T00:00:00Z`)) / 86_400_000);
  const takenBy = f.takenBy === "Other" ? f.otherName.trim() : f.takenBy;
  const amountNum = Number(f.amount.replace(/[$,\s]/g, ""));
  const needsRef = f.method === "check" || f.method === "card" || f.method === "transfer";

  const quick = (cents: number | null | undefined) => cents && cents > 0 ? (
    <button type="button" className="btn btn-sm" onClick={() => { setF({ ...f, amount: (cents / 100).toFixed(2) }); setConfirming(false); }}>{dollars(cents)}</button>
  ) : null;

  const go = () => start(async () => {
    setError(null);
    const r = await takePaymentAction({ loanId: loan.id, amount: f.amount, paidOn: f.paidOn, method: f.method, reference: f.reference, takenBy, note: f.note, requestId, confirmedOld: oldOk });
    if (r.ok && r.paymentId && r.receiptNo) setSaved({ paymentId: r.paymentId, receiptNo: r.receiptNo });
    else if (!r.ok) { setError(r.error); setConfirming(false); }
  });

  if (saved) {
    return (
      <div>
        <p className="text-lg font-semibold text-go">Payment recorded. Receipt {saved.receiptNo}.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link className="btn btn-primary" href={`/loans/${loan.id}/receipt/${saved.paymentId}`}>Print receipt</Link>
          <button type="button" className="btn" onClick={() => onDone(`Payment recorded (receipt ${saved.receiptNo}).`)}>Done</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!confirming) setConfirming(true); else go(); }}>
      <h2 className="section-title">Take payment</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="field">Amount ($)
          <input className="input" value={f.amount} onChange={set("amount")} inputMode="decimal" autoComplete="off" required autoFocus />
          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">Quick fill:
            {quick(loan.money.next?.cents)}{loan.money.lateCents > 0 && loan.money.lateCents !== loan.money.next?.cents ? quick(loan.money.lateCents) : null}
            {quick(loan.money.leftCents)}
          </span>
        </label>
        <label className="field">Date paid<input type="date" className="input" value={f.paidOn} max={today} onChange={set("paidOn")} required /></label>
        <label className="field">How<select className="input" value={f.method} onChange={set("method")}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="field">{f.method === "check" ? "Check number" : needsRef ? "Confirmation number" : "Reference (optional)"}<input className="input" value={f.reference} onChange={set("reference")} required={needsRef} autoComplete="off" /></label>
        <label className="field">Taken by
          <select className="input" value={f.takenBy} onChange={set("takenBy")}>{[...staff, "Other"].map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        {f.takenBy === "Other" && <label className="field">Name<input className="input" value={f.otherName} onChange={set("otherName")} required autoComplete="off" /></label>}
        <label className="field sm:col-span-2">Note (optional)<input className="input" value={f.note} onChange={set("note")} autoComplete="off" /></label>
      </div>
      {daysBack > 30 && (
        <label className="mt-3 flex items-center gap-2 rounded-lg bg-sun-soft px-3 py-2 text-[15px]">
          <input type="checkbox" checked={oldOk} onChange={(e) => setOldOk(e.target.checked)} /> Yes, this payment really was {daysBack} days ago.
        </label>
      )}
      <Err text={error} />
      {confirming ? (
        <div className="mt-4 rounded-xl bg-azure-soft p-4 ring-1 ring-azure/30">
          <p className="text-lg font-semibold">Record {Number.isFinite(amountNum) ? dollars(Math.round(amountNum * 100)) : f.amount} {METHOD_WORD[f.method]} from {loan.customerName}?</p>
          <div className="mt-3 flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Saving..." : "Yes, record it"}</button>
            <button type="button" className="btn" disabled={pending} onClick={() => setConfirming(false)}>Back</button>
          </div>
        </div>
      ) : (
        <button type="submit" className="btn btn-primary mt-4">Review payment</button>
      )}
    </form>
  );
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
      <p className="mt-1 text-sm text-muted">The hub adds no interest or fees on its own. If the official balance in {detail.loan.officialSystem} is different, change it here and say why. It stays in the history.</p>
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
      {to === "paid_off" && <p className="mt-3 text-sm text-muted">Before the title is released: the official system shows $0, the last payment has cleared, the lien release is signed, and the customer has the title.</p>}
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
    ["Official system", `${l.officialSystem}${l.officialAccount ? `, account ${l.officialAccount}` : ""}`],
    ["VIN", l.vin ?? (l.vinEnding ? `Ends ${l.vinEnding}` : "Not entered")],
    ["Email", l.email ?? "Not entered"],
  ];
  return <dl className="divide-y divide-line">{rows.map(([k, v]) => <div key={k} className="flex flex-wrap gap-x-4 px-4 py-2.5 text-[15px]"><dt className="w-52 text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>;
}
