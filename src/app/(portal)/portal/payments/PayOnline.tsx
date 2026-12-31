"use client";
import { useState, useTransition } from "react";
import { startOnlinePaymentAction } from "@/app/portal-actions";
import { cardFeeCents } from "@/lib/bhph/fee-core";

type Option = { label: string; cents: number };
const fmt = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Pick an amount, then go to Square's secure page. We never see a card or bank number. */
export default function PayOnline({ loanId, options, leftCents, feeOn }: { loanId: string; options: Option[]; leftCents: number; feeOn: boolean }) {
  const [cents, setCents] = useState(options[0]?.cents ?? 0);
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const typed = other.trim() !== "";
  const amount = typed ? Math.round(parseFloat(other.replace(/[^0-9.]/g, "")) * 100) : cents;
  const bad = !Number.isFinite(amount) || amount < 100 ? "The smallest online payment is $1.00." : amount > leftCents ? `That is more than what is left (${fmt(leftCents)}).` : null;
  const fee = !bad && amount > 0 ? cardFeeCents(amount, feeOn) : 0;
  const go = () => start(async () => {
    setError(null);
    const r = await startOnlinePaymentAction(loanId, amount);
    if (r.ok && r.url) window.location.href = r.url; else if (!r.ok) setError(r.error);
  });
  return (
    <section className="f-card p-5" aria-label="Pay online">
      <h2 className="font-semibold">Pay online</h2>
      <p className="mt-0.5 text-[13px] text-[var(--f-muted)]">Bank account or card, on Square&apos;s secure page.{feeOn && " A card processing fee is added. Zelle, Cash App, cash and check have no fee."}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.label} type="button" onClick={() => { setCents(o.cents); setOther(""); }} aria-pressed={!typed && cents === o.cents}
            className={`rounded-xl border px-3 py-2 text-left text-[14px] ${!typed && cents === o.cents ? "border-[var(--f-brand)] bg-[#fdf2f2] font-semibold" : "border-[var(--f-line)]"}`}>
            <span className="block text-[12px] text-[var(--f-muted)]">{o.label}</span>{fmt(o.cents)}
          </button>
        ))}
      </div>
      <label className="field mt-3">Or another amount<input className="input !h-12" inputMode="decimal" placeholder="$0.00" value={other} onChange={(e) => setOther(e.target.value)} /></label>
      {(error || (typed && bad)) && <p role="alert" className="mt-3 rounded-lg bg-[var(--f-red-soft)] px-3 py-2 text-sm font-medium text-[var(--f-red-text)]">{error ?? bad}</p>}
      {fee > 0 && (
        <dl className="mt-4 space-y-1.5 rounded-xl bg-[#f6f7f9] px-4 py-3 text-[14px]" aria-label="What you will pay">
          <div className="flex justify-between"><dt className="text-[var(--f-muted)]">Payment</dt><dd className="num">{fmt(amount)}</dd></div>
          <div className="flex justify-between"><dt className="text-[var(--f-muted)]">Card processing fee</dt><dd className="num">{fmt(fee)}</dd></div>
          <div className="flex justify-between border-t border-[var(--f-line)] pt-1.5 font-semibold"><dt>Total charged</dt><dd className="num">{fmt(amount + fee)}</dd></div>
        </dl>
      )}
      <button type="button" className="btn btn-primary mt-4 !h-12 w-full !text-[15px]" disabled={pending || Boolean(bad)} onClick={go}>{pending ? "Opening..." : `Pay ${Number.isFinite(amount) && amount > 0 ? fmt(amount + fee) : ""} online`}</button>
      {fee > 0 && <p className="mt-2 text-center text-[12px] text-[var(--f-muted)]">Only your {fmt(amount)} payment counts toward your balance. No fee with Zelle, Cash App, cash or check.</p>}
    </section>
  );
}
