"use client";
// Square's own bank window (it uses Plaid). The customer picks their bank and signs in there; we only get back one-time tokens, never an account number.
import { useEffect, useRef, useState, useTransition } from "react";
import { finishBankAction, startBankAction } from "@/app/portal-actions";

type TokenOut = { status?: string; token?: string; errors?: { message: string }[] };
type Ach = { tokenize: (o: Record<string, unknown>) => Promise<TokenOut | void>; addEventListener?: (n: string, f: (e: { detail?: { tokenResult?: TokenOut; error?: { message?: string } } }) => void) => void; removeEventListener?: (n: string, f: never) => void };
type Payments = { ach: (o: { redirectURI?: string; transactionId?: string }) => Promise<Ach> };

export type BankCfg = { amount: string; startDate: string; frequency: Record<string, unknown>; name: string };

function loadSquare(sandbox: boolean): Promise<void> {
  if (window.Square) return Promise.resolve();
  return new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = sandbox ? "https://sandbox.web.squarecdn.com/v1/square.js" : "https://web.squarecdn.com/v1/square.js";
    s.onload = () => ok(); s.onerror = () => no(new Error("Could not load the bank window."));
    document.head.appendChild(s);
  });
}

/** Square answers either with the returned promise or with an "ontokenization" event; accept whichever comes first. */
function tokenize(ach: Ach, opts: Record<string, unknown>): Promise<{ token?: string; error?: string }> {
  return new Promise((resolve) => {
    let done = false;
    const handler = (e: { detail?: { tokenResult?: TokenOut; error?: { message?: string } } }) => {
      const t = e.detail?.tokenResult;
      if (t?.status === "OK" && t.token) fin({ token: t.token }); else fin({ error: e.detail?.error?.message ?? t?.errors?.[0]?.message ?? "The bank link was cancelled." });
    };
    const fin = (r: { token?: string; error?: string }) => { if (done) return; done = true; ach.removeEventListener?.("ontokenization", handler as never); resolve(r); };
    ach.addEventListener?.("ontokenization", handler);
    Promise.resolve(ach.tokenize(opts)).then((r) => {
      if (r && typeof r === "object" && "status" in r) { if (r.status === "OK" && r.token) fin({ token: r.token }); else fin({ error: r.errors?.[0]?.message ?? "The bank link was cancelled." }); }
    }).catch((e: unknown) => fin({ error: e instanceof Error ? e.message : "The bank link was cancelled." }));
  });
}

export default function BankForm({ loanId, role, appId, locationId, sandbox, consent, bank, onSaved }: { loanId: string; role: "main" | "backup"; appId: string; locationId: string; sandbox: boolean; consent?: string; bank: BankCfg; onSaved: (label: string) => void }) {
  const ach = useRef<Ach | null>(null);
  const [ready, setReady] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        await loadSquare(sandbox);
        const payments = (await window.Square!.payments(appId, locationId)) as unknown as Payments;
        const a = await payments.ach({ redirectURI: `${window.location.origin}${window.location.pathname}`, transactionId: `ap-${loanId}-${role}` });
        if (!dead) { ach.current = a; setReady(true); }
      } catch { if (!dead) setError("The bank window did not load. Refresh the page and try again."); }
    })();
    return () => { dead = true; ach.current = null; };
  }, [appId, locationId, sandbox, loanId, role]);
  const save = () => start(async () => {
    setError(null);
    const a = ach.current; if (!a) return;
    const first = await tokenize(a, { accountHolderName: bank.name, intent: "STORE" });
    if (!first.token) { setError(first.error ?? "The bank link was cancelled."); return; }
    const s = await startBankAction(loanId, role, first.token);
    if (!s.ok) { setError(s.error); return; }
    const second = await tokenize(a, { intent: "RECURRING_CHARGE", bankAccountId: s.bankAccountId, amount: bank.amount, currency: "USD", frequency: bank.frequency, startDate: bank.startDate, variableAmount: true });
    if (!second.token) { setError(second.error ?? "The bank approval was cancelled."); return; }
    const r = await finishBankAction(loanId, role, s.bankAccountId, second.token, agreed);
    if (r.ok) onSaved(r.message); else setError(r.error);
  });
  return (
    <div>
      <p className="text-sm text-[var(--f-muted)]">You will pick your bank and sign in on Square&apos;s secure window. No fee for paying from your bank. A bank payment can take 2 to 3 business days to finish.</p>
      {consent && (
        <label className="mt-3 flex items-start gap-3 rounded-xl border border-[var(--f-line)] p-3 text-[13px] leading-snug">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><span>{consent}</span>
        </label>
      )}
      {!ready && !error && <p className="mt-3 text-sm text-[var(--f-muted)]">Loading the secure bank window...</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-[var(--f-red-soft)] px-3 py-2 text-sm font-medium text-[var(--f-red-text)]">{error}</p>}
      <button type="button" className="btn btn-primary mt-4 !h-12 w-full !text-[15px]" disabled={!ready || pending || (role === "main" && !agreed)} onClick={save}>{pending ? "Saving..." : role === "main" ? "Link my bank and turn on autopay" : "Link a backup bank"}</button>
    </div>
  );
}
