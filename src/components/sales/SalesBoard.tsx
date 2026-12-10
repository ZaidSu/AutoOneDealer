"use client";
// The Sales page: type in a sale by hand (like DeskManager) and see the recent sales.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { editSaleAction, undoSaleAction } from "@/app/actions";
import RecordSaleForm from "@/components/sales/RecordSaleForm";
import type { LotCar, SaleRow } from "@/lib/sales";

const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
const prettyPhone = (p: string | null) => (p ? p.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") : "");
const money = (n: number) => `$${n.toLocaleString("en-US")}`;

export default function SalesBoard({ sales, lot, today }: { sales: SaleRow[]; lot: LotCar[]; today: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const undo = (s: SaleRow) => {
    if (!window.confirm(`The sale to ${s.name || "this customer"} fell through?\n\nThe car goes back on the lot and the customer is no longer marked as a buyer.`)) return;
    start(async () => { const r = await undoSaleAction(s.key); setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Removed.") : r.error }); router.refresh(); });
  };
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", vehicle: "", price: "", date: "", coName: "", coPhone: "" });
  const [editMsg, setEditMsg] = useState<string | null>(null);
  const startEdit = (s: SaleRow) => {
    setEditing(s.key); setEditMsg(null);
    setForm({ name: s.name ?? "", phone: s.phone ?? "", vehicle: s.vehicle ?? "", price: s.price != null ? String(s.price) : "",
      date: new Date(s.purchasedAt).toLocaleDateString("en-CA", { timeZone: "America/Chicago" }), coName: s.coName ?? "", coPhone: s.coPhone ?? "" });
  };
  const saveEdit = (s: SaleRow) => start(async () => {
    const r = await editSaleAction({ key: s.key, ...form });
    if (!r.ok) return setEditMsg(r.error);
    setEditing(null); setMsg({ ok: true, text: r.message ?? "Saved." }); router.refresh();
  });
  const needle = q.trim().toLowerCase();
  const shown = sales.filter((s) => !needle || `${s.name ?? ""} ${s.vehicle ?? ""} ${s.phone ?? ""}`.toLowerCase().includes(needle));

  return (
    <div>
      <section id="log-sale" aria-labelledby="log-title" className="panel relative mb-8 scroll-mt-6 overflow-hidden p-5">
        <span aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#2f6fed] via-[#0ca7a0] to-[#12a150]" />
        <h2 id="log-title" className="section-title">Record a sale</h2>
        <p className="mt-1 text-[15px] text-muted">
          Type the sale in here when a car is sold. The car moves to Sold, the customer (and co-buyer, if any) is saved, and a week later the AI texts to check in and ask for a Google review.
        </p>
        <div className="mt-4"><RecordSaleForm lot={lot} today={today} /></div>
      </section>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="section-title">Recent sales <span className="text-muted">{sales.length}</span></h2>
        <input className="input mt-0 ml-auto h-10 max-w-[260px] flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or car" aria-label="Search sales" />
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mb-3 text-[15px] font-medium ${msg.ok ? "text-go-dark" : "text-signal"}`}>{msg.text}</p>}
      {shown.length === 0 ? <p className="panel p-6 text-muted">{sales.length ? "Nothing matches that search." : "No sales yet. Use Record a sale above."}</p> : (
        <ul className="grid gap-3">
          {shown.map((s) => {
            return (
              <li key={s.key + s.purchasedAt} className="panel relative flex flex-wrap items-center gap-x-5 gap-y-2 overflow-hidden p-4 pl-5">
                <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: "#12a150" }} />
                <div className="min-w-[220px] flex-1">
                  <p className="text-[17px] font-bold">{s.name || "No name"}</p>
                  <p className="text-[15px] text-muted">{s.vehicle || "Car not entered"}{s.price ? ` · ${money(s.price)}` : ""}{s.phone ? ` · ${prettyPhone(s.phone)}` : ""}</p>
                  {s.coName && <p className="text-[15px] text-muted">Co-buyer: {s.coName}{s.coPhone ? ` · ${prettyPhone(s.coPhone)}` : ""}</p>}
                  <p className="text-sm text-faint">Bought {day(s.purchasedAt)}{s.vin ? ` · VIN ${s.vin}` : ""}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-sm" disabled={pending} onClick={() => (editing === s.key ? setEditing(null) : startEdit(s))}>{editing === s.key ? "Cancel" : "Edit"}</button>
                  <a className="btn btn-sm" href={`/customers/${encodeURIComponent(s.key)}`}>Open customer</a>
                  <button type="button" className="btn btn-sm text-signal" disabled={pending} onClick={() => undo(s)}>Sale fell through</button>
                </div>
                {editing === s.key && (
                  <div className="basis-full border-t border-line pt-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="field">Buyer name<input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                      <label className="field">Buyer phone<input className="input" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
                      <label className="field">Car<input className="input" value={form.vehicle} onChange={(e) => setForm({ ...form, vehicle: e.target.value })} /></label>
                      <label className="field">Sold for ($)<input className="input" inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
                      <label className="field">Day of sale<input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
                      {s.coName ? <>
                        <label className="field">Co-buyer name<input className="input" value={form.coName} onChange={(e) => setForm({ ...form, coName: e.target.value })} /></label>
                        <label className="field">Co-buyer phone<input className="input" inputMode="tel" value={form.coPhone} onChange={(e) => setForm({ ...form, coPhone: e.target.value })} /></label>
                      </> : null}
                    </div>
                    {editMsg && <p role="alert" className="mt-2 text-[15px] font-medium text-signal">{editMsg}</p>}
                    <div className="mt-3 flex gap-2">
                      <button type="button" className="btn btn-red" disabled={pending} onClick={() => saveEdit(s)}>{pending ? "Saving…" : "Save changes"}</button>
                      <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
