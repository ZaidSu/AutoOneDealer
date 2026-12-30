"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { turnOffAutopayAction } from "@/app/portal-actions";
import CardForm from "./CardForm";

type Cfg = { appId: string; locationId: string; sandbox: boolean };

export default function AutopayClient({ loanId, cfg, current, consent }: { loanId: string; cfg: Cfg; current: { main: string; backup: string | null } | null; consent: string }) {
  const router = useRouter();
  const [addBackup, setAddBackup] = useState(false);
  const [change, setChange] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const saved = (m: string) => { setNote(m); setAddBackup(false); setChange(false); router.refresh(); };
  if (!current || change) {
    return (
      <section className="f-card p-5" aria-label="Turn on autopay">
        <h2 className="font-semibold">{current ? "Change your card" : "Turn on autopay"}</h2>
        <p className="mb-3 mt-0.5 text-[13px] text-[var(--f-muted)]">Your card details go straight to Square. Auto One Motors never sees or keeps your card number.</p>
        <CardForm loanId={loanId} role="main" {...cfg} consent={consent} onSaved={saved} />
        {change && <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setChange(false)}>Cancel</button>}
      </section>
    );
  }
  return (
    <>
      {note && <p role="status" className="mb-4 rounded-xl bg-[var(--f-green-soft)] px-4 py-3 text-sm font-medium text-[var(--f-green)]">{note}</p>}
      <section className="f-card divide-y divide-[var(--f-line)]" aria-label="Autopay is on">
        <div className="px-5 py-4"><p className="text-[13px] text-[var(--f-muted)]">Autopay is on</p><p className="font-semibold">{current.main}</p></div>
        <div className="px-5 py-4"><p className="text-[13px] text-[var(--f-muted)]">Backup card</p><p className="font-semibold">{current.backup ?? "None"}</p></div>
      </section>
      <p className="mt-3 text-[13px] text-[var(--f-muted)]">We charge your card at 9 AM on the day each payment is due. If it does not go through we try your backup card, and try again the next day.</p>
      {!current.backup && !addBackup && <button type="button" className="btn mt-4 w-full" onClick={() => setAddBackup(true)}>Add a backup card</button>}
      {addBackup && <section className="f-card mt-4 p-5"><h2 className="mb-3 font-semibold">Backup card</h2><CardForm loanId={loanId} role="backup" {...cfg} onSaved={saved} /></section>}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button type="button" className="btn" onClick={() => setChange(true)}>Change card</button>
        <button type="button" className="btn" disabled={pending} onClick={() => start(async () => { if (!confirm("Turn off autopay? You will need to pay each payment yourself.")) return; await turnOffAutopayAction(loanId); router.refresh(); })}>Turn off autopay</button>
      </div>
    </>
  );
}
