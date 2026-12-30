"use client";
// Add a loan: customer, car, payment plan, on one page. These loans are already part way through, so the starting balance is
// what is owed TODAY, not the original amount. The next 5 due dates are shown before saving so a wrong date is easy to spot.
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { createLoanAction } from "@/app/bhph-actions";
import { FREQUENCIES, previewDueDates, type Freq } from "@/lib/bhph/loan-math";
import { dayText } from "@/lib/bhph/money";

export default function AddLoanForm({ today }: { today: string }) {
  const router = useRouter();
  const [f, setF] = useState({
    customerName: "", phone: "", email: "", vehicle: "", vin: "", contractDate: "", sendPortal: true,
    totalPrice: "", downPayment: "", payment: "", frequency: "monthly", semiDay1: "1", semiDay2: "15", firstDue: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const preview = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.firstDue)) return [];
    const days: [number, number] | undefined = f.frequency === "semimonthly" ? [Number(f.semiDay1), Number(f.semiDay2)] : undefined;
    try { return previewDueDates(f.firstDue, f.frequency as Freq, days); } catch { return []; }
  }, [f.firstDue, f.frequency, f.semiDay1, f.semiDay2]);

  const save = () => start(async () => {
    setError(null);
    const r = await createLoanAction(f);
    if (r.ok && r.id) router.push(`/loans/${r.id}${r.portal === "sent" || r.portal === "failed" ? `?portal=${r.portal}` : ""}`);
    else if (!r.ok) setError(r.error);
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="max-w-3xl space-y-8">
      <section className="panel p-5">
        <h2 className="section-title">1. Customer</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field sm:col-span-2">Name<input className="input" value={f.customerName} onChange={set("customerName")} autoComplete="off" required /></label>
          <label className="field">Phone<input className="input" value={f.phone} onChange={set("phone")} inputMode="tel" placeholder="(214) 555-0100" autoComplete="off" required /></label>
          <label className="field">Email <span className="font-normal">(optional)</span><input className="input" value={f.email} onChange={set("email")} inputMode="email" autoComplete="off" /></label>
        </div>
        <p className="mt-3 text-sm text-muted">Don&apos;t type Social Security, driver&apos;s license, card or bank numbers anywhere in here.</p>
      </section>

      <section className="panel p-5">
        <h2 className="section-title">2. The car</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field sm:col-span-2">Car<input className="input" value={f.vehicle} onChange={set("vehicle")} placeholder="2018 Infiniti Q50" autoComplete="off" required /></label>
          <label className="field">VIN <span className="font-normal">(17 characters)</span><input className="input uppercase" value={f.vin} onChange={(e) => setF({ ...f, vin: e.target.value.toUpperCase() })} maxLength={17} minLength={17} autoComplete="off" required /></label>
          <label className="field">Contract date <span className="font-normal">(optional)</span><input type="date" className="input" value={f.contractDate} onChange={set("contractDate")} /></label>
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="section-title">3. Payment plan</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field">Total price ($)<input className="input" value={f.totalPrice} onChange={set("totalPrice")} inputMode="decimal" placeholder="9500.00" autoComplete="off" required /></label>
          <label className="field">Down payment ($) <span className="font-normal">(if any)</span><input className="input" value={f.downPayment} onChange={set("downPayment")} inputMode="decimal" placeholder="0.00" autoComplete="off" /></label>
          <label className="field">Payment amount ($)<input className="input" value={f.payment} onChange={set("payment")} inputMode="decimal" placeholder="450.00" autoComplete="off" required /></label>
          <label className="field">How often<select className="input" value={f.frequency} onChange={set("frequency")}>{FREQUENCIES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
          {f.frequency === "semimonthly" && (
            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <label className="field">First day of the month<input className="input" value={f.semiDay1} onChange={set("semiDay1")} inputMode="numeric" /></label>
              <label className="field">Second day of the month<input className="input" value={f.semiDay2} onChange={set("semiDay2")} inputMode="numeric" /></label>
            </div>
          )}
          <label className="field">Next payment due<input type="date" className="input" value={f.firstDue} onChange={set("firstDue")} required /></label>
        </div>
        <label className="mt-4 flex items-start gap-2 rounded-lg bg-[#f6f7f9] px-3 py-2.5 text-sm">
          <input type="checkbox" className="mt-0.5" checked={f.sendPortal} onChange={(e) => setF({ ...f, sendPortal: e.target.checked })} />
          <span>Text the customer a link to create their password. They sign in at pay.autoonemotorstx.com to see their balance and payments.</span>
        </label>
        {preview.length > 0 && (
          <div className="mt-4 rounded-xl bg-paper p-4 ring-1 ring-line">
            <p className="text-sm font-semibold">Payments are expected payments on:</p>
            <p className="mt-1 text-[15px]">{preview.map(dayText).join("  ·  ")}</p>
            <p className="mt-1 text-sm text-muted">If the first date is wrong, change &quot;Next payment due&quot; now. It can&apos;t be edited after payments are recorded.</p>
          </div>
        )}
      </section>

      {error && <p role="alert" className="rounded-xl bg-signal-soft px-4 py-3 font-medium text-signal-dark">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Saving..." : "Add loan"}</button>
        <button type="button" className="btn" onClick={() => router.push("/loans")}>Cancel</button>
      </div>
    </form>
  );
}
