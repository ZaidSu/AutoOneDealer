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
    customerName: "", phone: "", email: "", vehicle: "", vin: "", vinEnding: "", stockNumber: "", contractDate: "",
    startingBalance: "", balanceAsOf: today, payment: "", frequency: "monthly", semiDay1: "1", semiDay2: "15", firstDue: "",
    behind: "0", behindSince: "", officialSystem: "Desk Manager", officialAccount: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const preview = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.firstDue)) return [];
    const days: [number, number] | undefined = f.frequency === "semimonthly" ? [Number(f.semiDay1), Number(f.semiDay2)] : undefined;
    try { return previewDueDates(f.firstDue, f.frequency as Freq, days); } catch { return []; }
  }, [f.firstDue, f.frequency, f.semiDay1, f.semiDay2]);
  const behindNum = Number(String(f.behind).replace(/[^\d.]/g, "")) || 0;

  const save = () => start(async () => {
    setError(null);
    const r = await createLoanAction(f);
    if (r.ok && r.id) router.push(`/loans/${r.id}`);
    else if (!r.ok) setError(r.error);
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="max-w-3xl space-y-8">
      <section className="panel p-5">
        <h2 className="section-title">1. Customer</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field sm:col-span-2">Name<input className="input" value={f.customerName} onChange={set("customerName")} autoComplete="off" required /></label>
          <label className="field">Phone<input className="input" value={f.phone} onChange={set("phone")} inputMode="tel" placeholder="(214) 555-0100" autoComplete="off" /></label>
          <label className="field">Email <span className="font-normal">(optional)</span><input className="input" value={f.email} onChange={set("email")} inputMode="email" autoComplete="off" /></label>
        </div>
        <p className="mt-3 text-sm text-muted">Don&apos;t type Social Security, driver&apos;s license, card or bank numbers anywhere in here.</p>
      </section>

      <section className="panel p-5">
        <h2 className="section-title">2. The car</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field sm:col-span-2">Car<input className="input" value={f.vehicle} onChange={set("vehicle")} placeholder="2018 Infiniti Q50" autoComplete="off" required /></label>
          <label className="field">VIN <span className="font-normal">(17 characters, if you have it)</span><input className="input uppercase" value={f.vin} onChange={(e) => setF({ ...f, vin: e.target.value.toUpperCase() })} maxLength={17} autoComplete="off" /></label>
          <label className="field">Last 6 of the VIN {f.vin ? <span className="font-normal">(filled from the VIN)</span> : null}<input className="input uppercase" value={f.vin.length === 17 ? f.vin.slice(-6) : f.vinEnding} onChange={(e) => setF({ ...f, vinEnding: e.target.value.toUpperCase() })} maxLength={8} disabled={f.vin.length === 17} autoComplete="off" /></label>
          <label className="field">Stock # <span className="font-normal">(optional)</span><input className="input" value={f.stockNumber} onChange={set("stockNumber")} placeholder="aom138" autoComplete="off" /></label>
          <label className="field">Contract date <span className="font-normal">(optional)</span><input type="date" className="input" value={f.contractDate} onChange={set("contractDate")} /></label>
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="section-title">3. Payment plan</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field">Owed today ($)<input className="input" value={f.startingBalance} onChange={set("startingBalance")} inputMode="decimal" placeholder="6300.00" autoComplete="off" required /></label>
          <label className="field">As of (the date of that number)<input type="date" className="input" value={f.balanceAsOf} max={today} onChange={set("balanceAsOf")} required /></label>
          <label className="field">Payment amount ($)<input className="input" value={f.payment} onChange={set("payment")} inputMode="decimal" placeholder="450.00" autoComplete="off" required /></label>
          <label className="field">How often<select className="input" value={f.frequency} onChange={set("frequency")}>{FREQUENCIES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
          {f.frequency === "semimonthly" && (
            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <label className="field">First day of the month<input className="input" value={f.semiDay1} onChange={set("semiDay1")} inputMode="numeric" /></label>
              <label className="field">Second day of the month<input className="input" value={f.semiDay2} onChange={set("semiDay2")} inputMode="numeric" /></label>
            </div>
          )}
          <label className="field">Next payment due<input type="date" className="input" value={f.firstDue} onChange={set("firstDue")} required /></label>
          <label className="field">Behind today ($)<input className="input" value={f.behind} onChange={set("behind")} inputMode="decimal" autoComplete="off" /></label>
          {behindNum > 0 && <label className="field">Behind since (the day they first fell behind)<input type="date" className="input" value={f.behindSince} max={today} onChange={set("behindSince")} required /></label>}
          <label className="field">Official system<select className="input" value={f.officialSystem} onChange={set("officialSystem")}>{["Desk Manager", "DealerCenter", "Paper", "Other"].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="field">Account number there <span className="font-normal">(optional)</span><input className="input" value={f.officialAccount} onChange={set("officialAccount")} autoComplete="off" /></label>
        </div>
        {preview.length > 0 && (
          <div className="mt-4 rounded-xl bg-paper p-4 ring-1 ring-line">
            <p className="text-sm font-semibold">The hub will expect payments on:</p>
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
