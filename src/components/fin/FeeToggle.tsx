"use client";
// Owner switch: does the customer pay the card processing fee (on) or does the dealership absorb it (off)?
import { useState, useTransition } from "react";
import { setCardFeeAction } from "@/app/bhph-actions";

export default function FeeToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const flip = () => start(async () => { const next = !on; const r = await setCardFeeAction(next); if (r.ok) { setOn(next); setMsg(r.message ?? null); } else setMsg(r.error); });
  return (
    <div className="f-card mx-auto mt-4 flex max-w-[1200px] flex-wrap items-center justify-between gap-3 p-4 text-sm sm:mx-6">
      <div>
        <p className="font-semibold">Card fee: {on ? "customers pay it" : "off (the dealership pays)"}</p>
        <p className="text-[var(--f-muted)]">When on, customers who pay by card or autopay add the processing fee (never more than $10 or 5% of the payment, the Texas limit). Zelle, Cash App, cash and check have no fee.</p>
        {msg && <p role="status" className="mt-1 text-[var(--f-green)]">{msg}</p>}
      </div>
      <button type="button" className="btn" disabled={pending} onClick={flip}>{on ? "Turn off the fee" : "Turn on the fee"}</button>
    </div>
  );
}
