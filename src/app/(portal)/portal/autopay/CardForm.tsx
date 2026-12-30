"use client";
// Square's own secure card box. The card number goes from the customer's browser straight to Square; we only get back a one-time token.
import { useEffect, useRef, useState, useTransition } from "react";
import { saveCardAction } from "@/app/portal-actions";

type SquareCard = { attach: (sel: string) => Promise<void>; tokenize: () => Promise<{ status: string; token?: string; errors?: { message: string }[] }>; destroy: () => Promise<void> };
declare global { interface Window { Square?: { payments: (appId: string, locationId: string) => Promise<{ card: () => Promise<SquareCard> }> } } }

function loadSquare(sandbox: boolean): Promise<void> {
  if (window.Square) return Promise.resolve();
  return new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = sandbox ? "https://sandbox.web.squarecdn.com/v1/square.js" : "https://web.squarecdn.com/v1/square.js";
    s.onload = () => ok(); s.onerror = () => no(new Error("Could not load the card box."));
    document.head.appendChild(s);
  });
}

export default function CardForm({ loanId, role, appId, locationId, sandbox, consent, onSaved }: { loanId: string; role: "main" | "backup"; appId: string; locationId: string; sandbox: boolean; consent?: string; onSaved: (label: string) => void }) {
  const card = useRef<SquareCard | null>(null);
  const [ready, setReady] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        await loadSquare(sandbox);
        const payments = await window.Square!.payments(appId, locationId);
        const c = await payments.card();
        if (dead) { await c.destroy(); return; }
        await c.attach(`#card-${role}`);
        card.current = c; setReady(true);
      } catch { if (!dead) setError("The card box did not load. Refresh the page and try again."); }
    })();
    return () => { dead = true; card.current?.destroy().catch(() => undefined); card.current = null; };
  }, [appId, locationId, sandbox, role]);
  const save = () => start(async () => {
    setError(null);
    const t = await card.current?.tokenize();
    if (!t || t.status !== "OK" || !t.token) { setError(t?.errors?.[0]?.message ?? "Check the card details and try again."); return; }
    const r = await saveCardAction(loanId, role, t.token, agreed);
    if (r.ok) onSaved(r.message ?? "Saved."); else setError(r.error);
  });
  return (
    <div>
      <div id={`card-${role}`} className="min-h-[92px]" aria-label="Card details" />
      {!ready && !error && <p className="text-sm text-[var(--f-muted)]">Loading the secure card box...</p>}
      {consent && (
        <label className="mt-3 flex items-start gap-3 rounded-xl border border-[var(--f-line)] p-3 text-[13px] leading-snug">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><span>{consent}</span>
        </label>
      )}
      {error && <p role="alert" className="mt-3 rounded-lg bg-[var(--f-red-soft)] px-3 py-2 text-sm font-medium text-[var(--f-red-text)]">{error}</p>}
      <button type="button" className="btn btn-primary mt-4 !h-12 w-full !text-[15px]" disabled={!ready || pending || (role === "main" && !agreed)} onClick={save}>{pending ? "Saving..." : role === "main" ? "Turn on autopay" : "Save backup card"}</button>
    </div>
  );
}
