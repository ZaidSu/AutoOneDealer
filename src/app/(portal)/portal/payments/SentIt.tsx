"use client";
// After paying by Zelle or Cash App the customer tells us how much, so staff can check and record it.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { claimPaymentAction } from "@/app/portal-actions";

export default function SentIt({ loanId, methods, defaultCents }: { loanId: string; methods: ("zelle" | "cashapp")[]; defaultCents: number }) {
  const router = useRouter();
  const [method, setMethod] = useState<"zelle" | "cashapp">(methods[0]);
  const [amount, setAmount] = useState(defaultCents > 0 ? (defaultCents / 100).toFixed(2) : "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const send = () => start(async () => {
    setMsg(null);
    const r = await claimPaymentAction(loanId, method, amount);
    if (r.ok) { setMsg({ ok: true, text: "Thank you. We will check it and update your balance." }); router.refresh(); } else setMsg({ ok: false, text: r.error });
  });
  return (
    <section className="f-card mt-3 p-5" aria-label="I sent a payment">
      <h2 className="font-semibold">Already sent it?</h2>
      <p className="mt-0.5 text-[13px] text-[var(--f-muted)]">Tell us how much you sent. We check it and update your balance. It does not count until we confirm.</p>
      <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="How you paid">
        {methods.map((m) => <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} style={method === m ? { background: m === "zelle" ? "#6D1ED4" : "#00B843", borderColor: m === "zelle" ? "#6D1ED4" : "#00B843", color: "#fff" } : { borderColor: m === "zelle" ? "#6D1ED4" : "#00B843", color: m === "zelle" ? "#6D1ED4" : "#008a31" }} className="rounded-xl border-2 px-3 py-2.5 text-[14px] font-semibold">{m === "zelle" ? "Zelle" : "Cash App"}</button>)}
      </div>
      <label className="field mt-3">Amount you sent<input className="input !h-12" inputMode="decimal" placeholder="$0.00" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 rounded-lg px-3 py-2 text-sm font-medium ${msg.ok ? "bg-[var(--f-green-soft)] text-[var(--f-green)]" : "bg-[var(--f-red-soft)] text-[var(--f-red-text)]"}`}>{msg.text}</p>}
      <button type="button" className="btn btn-primary mt-4 !h-12 w-full !text-[15px]" disabled={pending} onClick={send}>{pending ? "Sending..." : "I sent it"}</button>
    </section>
  );
}
