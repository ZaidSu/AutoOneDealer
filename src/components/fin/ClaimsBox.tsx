"use client";
// "Customer says they paid": staff check their bank or Cash App, then Confirm (records the payment) or Deny.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { confirmClaimAction, denyClaimAction } from "@/app/bhph-actions";

export type ClaimRow = { id: string; customerName: string; accountNo: string; amountCents: number; method: "zelle" | "cashapp"; createdAt: string };
const when = (iso: string) => new Date(iso.replace(" ", "T") + (iso.includes("+") || iso.endsWith("Z") ? "" : "Z")).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function One({ c }: { c: ClaimRow }) {
  const router = useRouter();
  const [amount, setAmount] = useState((c.amountCents / 100).toFixed(2));
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { setErr(null); const r = await f(); if (r.ok) router.refresh(); else setErr(r.error ?? "Try again."); });
  return (
    <li className="rounded-lg border border-[#b2ddff] bg-white p-3">
      <p className="text-sm"><b>{c.customerName}</b> ({c.accountNo}) says they sent it by <b>{c.method === "zelle" ? "Zelle" : "Cash App"}</b> · {when(c.createdAt)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-sm">$<input className="input !h-9 !w-28" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount received" /></label>
        <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => run(() => confirmClaimAction(c.id, amount))}>Confirm, money arrived</button>
        <button type="button" className="btn btn-sm" disabled={pending} onClick={() => { if (confirm("Deny this? Nothing will be recorded.")) run(() => denyClaimAction(c.id)); }}>Deny</button>
      </div>
      {err && <p role="alert" className="mt-2 text-sm font-medium text-[var(--f-red-text)]">{err}</p>}
    </li>
  );
}

export default function ClaimsBox({ claims }: { claims: ClaimRow[] }) {
  if (claims.length === 0) return null;
  return (
    <div className="mx-auto mt-4 max-w-[1200px] px-4 sm:px-6">
      <div role="status" className="rounded-xl border border-[#84caff] bg-[#eff8ff] p-4">
        <p className="font-semibold text-[#175cd3]">{claims.length === 1 ? "1 payment to confirm" : `${claims.length} payments to confirm`}</p>
        <p className="mb-2 text-sm text-[#344054]">Check your bank or Cash App first. Confirm only if the money is there. The amount can be fixed before you confirm.</p>
        <ul className="space-y-2">{claims.map((c) => <One key={c.id} c={c} />)}</ul>
      </div>
    </div>
  );
}
