"use client";
// Record a payment in a slide-out panel: pick the account, see the balance before and after, confirm, then print the receipt.
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { takePaymentAction } from "@/app/bhph-actions";
import Icon from "./Icon";
import { dollars } from "@/lib/bhph/money";

export type PayAccount = { id: string; name: string; accountNo: string; vehicle: string; leftCents: number; nextCents: number | null; lateCents: number };
const METHODS = [["cash", "Cash"], ["check", "Check"], ["card", "Card (taken elsewhere)"], ["zelle", "Zelle"], ["cashapp", "Cash App"], ["transfer", "Bank transfer"], ["other", "Other"]] as const;

export default function RecordPaymentSheet({ accounts, staff, today, open, onClose, onDone, initialId }: {
  accounts: PayAccount[]; staff: string[]; today: string; open: boolean; onClose: () => void; onDone: () => void; initialId?: string;
}) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [loanId, setLoanId] = useState(initialId ?? "");
  const [q, setQ] = useState("");
  const [f, setF] = useState({ amount: "", paidOn: today, method: "cash", reference: "", takenBy: staff[0] ?? "Other", other: "", note: "" });
  const [oldOk, setOldOk] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ paymentId: string; receiptNo: number } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, onClose]);
  useEffect(() => { if (open) { setRequestId(crypto.randomUUID()); setSaved(null); setError(null); setConfirming(false); setF((x) => ({ ...x, amount: "", reference: "", note: "", paidOn: today })); if (initialId) setLoanId(initialId); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const acct = accounts.find((a) => a.id === loanId) ?? null;
  const matches = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (n ? accounts.filter((a) => a.name.toLowerCase().includes(n) || a.accountNo.toLowerCase().includes(n) || a.vehicle.toLowerCase().includes(n)) : accounts).slice(0, 6);
  }, [accounts, q]);
  const cents = Math.round(Number(f.amount.replace(/[$,\s]/g, "")) * 100);
  const valid = Number.isFinite(cents) && cents > 0;
  const after = acct && valid ? acct.leftCents - cents : null;
  const daysBack = Math.round((+new Date(`${today}T00:00:00Z`) - +new Date(`${f.paidOn || today}T00:00:00Z`)) / 86_400_000);
  const takenBy = f.takenBy === "Other" ? f.other.trim() : f.takenBy;
  const needsRef = f.method === "check" || f.method === "card" || f.method === "transfer";
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setConfirming(false); };

  if (!open) return null;
  const submit = () => start(async () => {
    setError(null);
    const r = await takePaymentAction({ loanId, amount: f.amount, paidOn: f.paidOn, method: f.method, reference: f.reference, takenBy, note: f.note, requestId, confirmedOld: oldOk });
    if (r.ok && r.paymentId && r.receiptNo) { setSaved({ paymentId: r.paymentId, receiptNo: r.receiptNo }); onDone(); }
    else if (!r.ok) { setError(r.error); setConfirming(false); }
  });

  return (
    <>
      <button type="button" className="f-overlay" aria-label="Close" onClick={onClose} />
      <aside className="f-sheet fin" role="dialog" aria-modal="true" aria-label="Record payment">
        <div className="flex items-center justify-between border-b border-[var(--f-line)] px-5 py-4">
          <h2 className="text-lg font-semibold tracking-tight">Record payment</h2>
          <button type="button" className="btn btn-ghost !size-9 !p-0" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>
        {saved ? (
          <div className="p-6 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-[var(--f-green-soft)] text-[var(--f-green)]"><Icon name="check" className="size-7" strokeWidth={2.2} /></span>
            <h3 className="mt-4 text-xl font-semibold">Payment recorded</h3>
            <p className="mt-1 text-[var(--f-muted)]">{dollars(cents)} from {acct?.name} · receipt {saved.receiptNo}</p>
            {after != null && <p className="num mt-2 text-sm">Balance now {dollars(Math.max(0, after))}</p>}
            <div className="mt-6 flex flex-col gap-2">
              <Link className="btn btn-primary !h-11" href={`/loans/${loanId}/receipt/${saved.paymentId}`}>View or print receipt</Link>
              <button type="button" className="btn !h-11" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : (
          <form className="space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); if (!acct) return setError("Pick an account first."); if (!confirming) setConfirming(true); else submit(); }}>
            {!acct ? (
              <div>
                <label className="field">Account<input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, account number or car" autoComplete="off" /></label>
                <ul className="mt-2 divide-y divide-[var(--f-line)] rounded-lg border border-[var(--f-line)]">
                  {matches.length === 0 ? <li className="p-3 text-sm text-[var(--f-muted)]">No open account matches.</li> : matches.map((a) => (
                    <li key={a.id}><button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-[#f9fafb]" onClick={() => { setLoanId(a.id); if (a.nextCents) setF((x) => ({ ...x, amount: (a.nextCents! / 100).toFixed(2) })); }}>
                      <span><span className="block text-sm font-medium">{a.name}</span><span className="block text-[13px] text-[var(--f-muted)]">{a.vehicle} · {a.accountNo}</span></span>
                      <span className="num text-sm">{dollars(a.leftCents)}</span></button></li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--f-line)] bg-[#fcfcfd] p-4">
                <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{acct.name}</p><p className="text-[13px] text-[var(--f-muted)]">{acct.vehicle} · {acct.accountNo}</p></div>
                  <button type="button" className="text-[13px] font-medium text-[var(--f-brand)] hover:underline" onClick={() => { setLoanId(""); setConfirming(false); }}>Change</button></div>
                <dl className="mt-3 grid grid-cols-3 gap-3 text-[13px]">
                  <div><dt className="text-[var(--f-muted)]">Balance</dt><dd className="num text-[15px] font-semibold">{dollars(acct.leftCents)}</dd></div>
                  <div><dt className="text-[var(--f-muted)]">Next payment</dt><dd className="num text-[15px] font-semibold">{acct.nextCents ? dollars(acct.nextCents) : "—"}</dd></div>
                  <div><dt className="text-[var(--f-muted)]">Past due</dt><dd className={`num text-[15px] font-semibold ${acct.lateCents ? "text-[var(--f-red-text)]" : ""}`}>{acct.lateCents ? dollars(acct.lateCents) : "—"}</dd></div>
                </dl>
              </div>
            )}

            {acct && (<>
              <div>
                <label className="field">Amount ($)<input className="input" value={f.amount} onChange={set("amount")} inputMode="decimal" autoComplete="off" required /></label>
                <div className="mt-2 flex flex-wrap gap-2 text-[13px]">
                  {acct.nextCents ? <button type="button" className="btn btn-sm" onClick={() => { setF({ ...f, amount: (acct.nextCents! / 100).toFixed(2) }); setConfirming(false); }}>Next payment {dollars(acct.nextCents)}</button> : null}
                  {acct.lateCents > 0 && <button type="button" className="btn btn-sm" onClick={() => { setF({ ...f, amount: (acct.lateCents / 100).toFixed(2) }); setConfirming(false); }}>All past due {dollars(acct.lateCents)}</button>}
                  <button type="button" className="btn btn-sm" onClick={() => { setF({ ...f, amount: (acct.leftCents / 100).toFixed(2) }); setConfirming(false); }}>Pay in full {dollars(acct.leftCents)}</button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="field">Date paid<input type="date" className="input" value={f.paidOn} max={today} onChange={set("paidOn")} required /></label>
                <label className="field">Method<select className="input" value={f.method} onChange={set("method")}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                <label className="field">{f.method === "check" ? "Check number" : needsRef ? "Reference number" : "Reference (optional)"}<input className="input" value={f.reference} onChange={set("reference")} required={needsRef} autoComplete="off" /></label>
                <label className="field">Taken by<select className="input" value={f.takenBy} onChange={set("takenBy")}>{[...staff, "Other"].map((s) => <option key={s}>{s}</option>)}</select></label>
                {f.takenBy === "Other" && <label className="field col-span-2">Name<input className="input" value={f.other} onChange={set("other")} required autoComplete="off" /></label>}
                <label className="field col-span-2">Notes (optional)<input className="input" value={f.note} onChange={set("note")} autoComplete="off" /></label>
              </div>
              {daysBack > 30 && <label className="flex items-center gap-2 rounded-lg bg-[var(--f-amber-soft)] px-3 py-2 text-sm"><input type="checkbox" checked={oldOk} onChange={(e) => setOldOk(e.target.checked)} />Yes, this payment really was {daysBack} days ago.</label>}
              <div className="rounded-xl bg-[#f6f7f9] p-4 text-sm">
                <div className="flex justify-between"><span className="text-[var(--f-muted)]">Balance before</span><span className="num font-medium">{dollars(acct.leftCents)}</span></div>
                <div className="mt-1 flex justify-between"><span className="text-[var(--f-muted)]">This payment</span><span className="num font-medium">{valid ? `− ${dollars(cents)}` : "—"}</span></div>
                <div className="mt-2 flex justify-between border-t border-[var(--f-line-2)] pt-2"><span className="font-medium">Balance after</span><span className={`num text-base font-semibold ${after != null && after < 0 ? "text-[var(--f-red-text)]" : ""}`}>{after != null ? dollars(Math.max(0, after)) : "—"}</span></div>
                {after != null && after < 0 && <p className="mt-2 text-[var(--f-red-text)]">That is more than what is left to pay.</p>}
              </div>
            </>)}
            {error && <p role="alert" className="rounded-lg bg-[var(--f-red-soft)] px-3 py-2 text-sm font-medium text-[var(--f-red-text)]">{error}</p>}
            {acct && (confirming ? (
              <div className="rounded-xl border border-[#b2ccff] bg-[var(--f-blue-soft)] p-4">
                <p className="font-semibold">Record {valid ? dollars(cents) : f.amount} {f.method} from {acct.name}?</p>
                <div className="mt-3 flex gap-2"><button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Saving..." : "Yes, record it"}</button><button type="button" className="btn" disabled={pending} onClick={() => setConfirming(false)}>Back</button></div>
              </div>
            ) : <button type="submit" className="btn btn-primary !h-11 w-full" disabled={!valid}>Review payment</button>)}
          </form>
        )}
      </aside>
    </>
  );
}
