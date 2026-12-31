"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { turnOffAutopayAction } from "@/app/portal-actions";
import BankForm, { type BankCfg } from "./BankForm";
import CardForm from "./CardForm";

type Cfg = { appId: string; locationId: string; sandbox: boolean };

function Method({ loanId, role, cfg, bank, consent, bankConsent, onSaved }: { loanId: string; role: "main" | "backup"; cfg: Cfg; bank: BankCfg | null; consent?: string; bankConsent?: string; onSaved: (m: string) => void }) {
  const [kind, setKind] = useState<"card" | "bank">("card");
  return (
    <div>
      {bank && (
        <div role="tablist" aria-label="Payment method" className="mb-4 grid grid-cols-2 gap-2">
          {([["card", "Card"], ["bank", "Bank account"]] as const).map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={kind === k} className={`btn !h-11 ${kind === k ? "btn-primary" : ""}`} onClick={() => setKind(k)}>{label}</button>)}
        </div>
      )}
      {kind === "bank" && bank ? <BankForm loanId={loanId} role={role} {...cfg} consent={bankConsent} bank={bank} onSaved={onSaved} /> : <CardForm loanId={loanId} role={role} {...cfg} consent={consent} onSaved={onSaved} />}
    </div>
  );
}

export default function AutopayClient({ loanId, cfg, current, consent, bankConsent, bank }: { loanId: string; cfg: Cfg; current: { main: string; backup: string | null } | null; consent: string; bankConsent: string; bank: BankCfg | null }) {
  const router = useRouter();
  const [addBackup, setAddBackup] = useState(false);
  const [change, setChange] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const saved = (m: string) => { setNote(m); setAddBackup(false); setChange(false); router.refresh(); };
  if (!current || change) {
    return (
      <section className="f-card p-5" aria-label="Turn on autopay">
        <h2 className="font-semibold">{current ? "Change how you pay" : "Turn on autopay"}</h2>
        <p className="mb-3 mt-0.5 text-[13px] text-[var(--f-muted)]">Your card or bank details go straight to Square. Auto One Motors never sees or keeps your card or account number.</p>
        <Method loanId={loanId} role="main" cfg={cfg} bank={bank} consent={consent} bankConsent={bankConsent} onSaved={saved} />
        {change && <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setChange(false)}>Cancel</button>}
      </section>
    );
  }
  return (
    <>
      {note && <p role="status" className="mb-4 rounded-xl bg-[var(--f-green-soft)] px-4 py-3 text-sm font-medium text-[var(--f-green)]">{note}</p>}
      <section className="f-card divide-y divide-[var(--f-line)]" aria-label="Autopay is on">
        <div className="px-5 py-4"><p className="text-[13px] text-[var(--f-muted)]">Autopay is on</p><p className="font-semibold">{current.main}</p></div>
        <div className="px-5 py-4"><p className="text-[13px] text-[var(--f-muted)]">Backup</p><p className="font-semibold">{current.backup ?? "None"}</p></div>
      </section>
      <p className="mt-3 text-[13px] text-[var(--f-muted)]">We take each payment at 9 AM on the day it is due. If it does not go through we try your backup, and try again the next day. Bank payments can take 2 to 3 business days to finish.</p>
      {!current.backup && !addBackup && <button type="button" className="btn mt-4 w-full" onClick={() => setAddBackup(true)}>Add a backup</button>}
      {addBackup && <section className="f-card mt-4 p-5"><h2 className="mb-3 font-semibold">Backup</h2><Method loanId={loanId} role="backup" cfg={cfg} bank={bank} onSaved={saved} /></section>}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button type="button" className="btn" onClick={() => setChange(true)}>Change</button>
        <button type="button" className="btn" disabled={pending} onClick={() => start(async () => { if (!confirm("Turn off autopay? You will need to pay each payment yourself.")) return; await turnOffAutopayAction(loanId); router.refresh(); })}>Turn off autopay</button>
      </div>
    </>
  );
}
