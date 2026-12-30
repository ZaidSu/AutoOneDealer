"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markFinPaidAction, markFinUnpaidAction } from "@/app/finbill-actions";

export function InvoiceActions({ period, paid, isDeveloper }: { period: string; paid: boolean; isDeveloper: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { const r = await fn(); if (!r.ok) setError(r.error ?? "Something went wrong."); else { setError(null); router.refresh(); } });
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {error && <span role="alert" className="text-[13px] font-medium text-[var(--f-red-text)]">{error}</span>}
      {isDeveloper && (paid
        ? <button type="button" className="btn" disabled={pending} onClick={() => confirm("Mark this bill as not paid?") && run(() => markFinUnpaidAction(period))}>Mark not paid</button>
        : <button type="button" className="btn" disabled={pending} onClick={() => run(() => markFinPaidAction(period, "Card", ""))}>Mark paid</button>)}
      <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print / Save PDF</button>
    </div>
  );
}
