"use client";
// One paper title: where it is, check out / in, move, release, and every move it has made.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { checkInTitleAction, checkOutTitleAction, editTitleAction, moveTitleAction, releaseTitleAction } from "@/app/bhph-actions";
import { FOLDERS, folderName } from "@/lib/bhph/titles-core";
import type { Title, TitleEvent } from "@/lib/bhph/titles-store";

const when = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });
type Panel = "out" | "in" | "move" | "release" | "edit" | null;

export default function TitleDetailView({ title: t, events, staff, today }: { title: Title; events: TitleEvent[]; staff: string[]; today: string }) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [f, setF] = useState({ to: staff[0] ?? "", other: "", reason: "", folder: String(t.folder), releasedTo: "", on: today, note: t.note ?? "", brand: t.brand ?? "", owner: t.ownerOnTitle ?? "", lien: t.lienholder ?? "", state: t.state ?? "", stock: t.stockNumber ?? "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const car = [t.year, t.make, t.model].filter(Boolean).join(" ") || "Unknown car";
  const released = Boolean(t.releasedOn);

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) => start(async () => {
    setError(null);
    const r = await fn();
    if (r.ok) { setFlash(r.message ?? "Saved."); setPanel(null); router.refresh(); } else setError(r.error ?? "That didn't work.");
  });
  const folderSelect = (value: string, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void) => (
    <select className="input" value={value} onChange={onChange}>{FOLDERS.map((x) => <option key={x.n} value={x.n}>{x.n} {x.name}</option>)}</select>
  );
  const toName = f.to === "Other" ? f.other.trim() : f.to;

  return (
    <div className="max-w-3xl">
      <p className="mb-3 text-sm"><Link href="/titles" className="font-semibold text-azure hover:underline">← All titles</Link></p>
      <div className="panel p-5">
        <p className="font-mono text-3xl font-bold tracking-widest">{t.vinEnding}</p>
        <h1 className="page-title mt-1">{car}</h1>
        <p className="mt-1 text-muted">{[t.state, t.brand, t.stockNumber ? `stock ${t.stockNumber}` : null, t.vin ? `VIN ${t.vin}` : null].filter(Boolean).join(" · ")}</p>
        <p className="mt-4 text-xl font-semibold">
          {released ? `Released to ${t.releasedTo} on ${t.releasedOn}` : t.checkedOutTo ? `Out with ${t.checkedOutTo}${t.outDays ? ` for ${t.outDays} days` : " (today)"}` : `In folder ${t.folder}: ${folderName(t.folder)}`}
        </p>
        {t.checkedOutReason && !released && <p className="text-muted">Why: {t.checkedOutReason}</p>}
        {t.loanId && <p className="mt-2"><Link className="font-semibold text-azure underline" href={`/loans/${t.loanId}`}>Open loan: {t.loanCustomer}</Link></p>}
        {(t.ownerOnTitle || t.lienholder || t.note) && (
          <p className="mt-2 text-[15px] text-muted">{[t.ownerOnTitle ? `Owner on title: ${t.ownerOnTitle}` : null, t.lienholder ? `Lienholder: ${t.lienholder}` : null, t.note].filter(Boolean).join(" · ")}</p>
        )}
        {flash && <p role="status" className="mt-3 rounded-lg bg-go-soft px-3 py-2 font-medium text-go">{flash}</p>}
        {!released && (
          <div className="mt-4 flex flex-wrap gap-2">
            {t.checkedOutTo ? <button type="button" className="btn btn-primary" onClick={() => setPanel(panel === "in" ? null : "in")}>Check in</button>
              : <button type="button" className="btn btn-primary" onClick={() => setPanel(panel === "out" ? null : "out")}>Check out</button>}
            {!t.checkedOutTo && <button type="button" className="btn" onClick={() => setPanel(panel === "move" ? null : "move")}>Move to another folder</button>}
            <button type="button" className="btn" onClick={() => setPanel(panel === "release" ? null : "release")}>Release to customer</button>
            <button type="button" className="btn" onClick={() => setPanel(panel === "edit" ? null : "edit")}>Edit details</button>
          </div>
        )}
      </div>

      {panel && (
        <form className="panel mt-4 p-5" onSubmit={(e) => {
          e.preventDefault();
          if (panel === "out") run(() => checkOutTitleAction(t.id, toName, f.reason));
          if (panel === "in") run(() => checkInTitleAction(t.id, f.folder));
          if (panel === "move") run(() => moveTitleAction(t.id, f.folder));
          if (panel === "release") run(() => releaseTitleAction(t.id, f.releasedTo, f.on));
          if (panel === "edit") run(() => editTitleAction(t.id, { note: f.note, brand: f.brand, ownerOnTitle: f.owner, lienholder: f.lien, state: f.state, stockNumber: f.stock }));
        }}>
          {panel === "out" && (<>
            <h2 className="section-title">Check out</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="field">Who is taking it<select className="input" value={f.to} onChange={set("to")}>{[...staff, "Other"].map((s) => <option key={s}>{s}</option>)}</select></label>
              {f.to === "Other" && <label className="field">Name<input className="input" value={f.other} onChange={set("other")} required autoComplete="off" /></label>}
              <label className="field sm:col-span-2">Why<input className="input" value={f.reason} onChange={set("reason")} required placeholder="Taking to the DMV, auction, buyer..." autoComplete="off" /></label>
            </div>
          </>)}
          {panel === "in" && (<><h2 className="section-title">Check in</h2><label className="field mt-3 block max-w-sm">Back into folder{folderSelect(f.folder, set("folder"))}</label></>)}
          {panel === "move" && (<><h2 className="section-title">Move</h2><label className="field mt-3 block max-w-sm">New folder{folderSelect(f.folder, set("folder"))}</label></>)}
          {panel === "release" && (<>
            <h2 className="section-title">Release to customer</h2>
            <p className="mt-1 text-sm text-muted">Only after the loan is paid off, the lien release is signed, and the last payment has cleared.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="field">Released to<input className="input" value={f.releasedTo} onChange={set("releasedTo")} required autoComplete="off" /></label>
              <label className="field">Day<input type="date" className="input" value={f.on} max={today} onChange={set("on")} required /></label>
            </div>
          </>)}
          {panel === "edit" && (<>
            <h2 className="section-title">Edit details</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="field">State<input className="input" value={f.state} onChange={set("state")} autoComplete="off" /></label>
              <label className="field">Title brand<input className="input" value={f.brand} onChange={set("brand")} placeholder="Rebuilt salvage" autoComplete="off" /></label>
              <label className="field">Stock number<input className="input" value={f.stock} onChange={set("stock")} autoComplete="off" /></label>
              <label className="field">Owner on title<input className="input" value={f.owner} onChange={set("owner")} autoComplete="off" /></label>
              <label className="field">Lienholder<input className="input" value={f.lien} onChange={set("lien")} autoComplete="off" /></label>
              <label className="field">Note<input className="input" value={f.note} onChange={set("note")} autoComplete="off" /></label>
            </div>
          </>)}
          {error && <p role="alert" className="mt-3 rounded-lg bg-signal-soft px-3 py-2 font-medium text-signal-dark">{error}</p>}
          <button type="submit" className="btn btn-primary mt-4" disabled={pending}>{pending ? "Saving..." : "Save"}</button>
        </form>
      )}

      <h2 className="section-title mt-6">History</h2>
      <ul className="panel mt-2 divide-y divide-line">
        {events.map((e) => <li key={e.id} className="px-4 py-2.5 text-[15px]">{e.detail ?? e.event}<span className="block text-sm text-muted">{e.actor} · {when(e.createdAt)}</span></li>)}
      </ul>
    </div>
  );
}
