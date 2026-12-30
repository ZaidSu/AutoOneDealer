"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addTitleAction } from "@/app/bhph-actions";
import { FOLDERS } from "@/lib/bhph/titles-core";

export default function AddTitleForm() {
  const router = useRouter();
  const [f, setF] = useState({ vin: "", vinEnding: "", year: "", make: "", model: "", state: "Texas", brand: "", stockNumber: "", folder: "2", note: "", ownerOnTitle: "", lienholder: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const field = (k: keyof typeof f, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="field">{label}<input className="input" value={f[k]} onChange={set(k)} autoComplete="off" {...extra} /></label>
  );
  return (
    <form className="panel max-w-3xl p-5" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addTitleAction(f); if (r.ok && r.id) router.push(`/titles/${r.id}`); else if (!r.ok) setError(r.error); }); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("vin", "Full VIN (if you have it)", { maxLength: 30 })}
        {field("vinEnding", "Last 6 of the VIN (if no full VIN)", { maxLength: 8 })}
        {field("year", "Year", { inputMode: "numeric", maxLength: 4 })}
        {field("make", "Make")}
        {field("model", "Model")}
        {field("stockNumber", "Stock number")}
        {field("state", "State on the title")}
        {field("brand", "Title brand (like rebuilt salvage)")}
        {field("ownerOnTitle", "Owner on the title")}
        {field("lienholder", "Lienholder")}
        <label className="field">Folder<select className="input" value={f.folder} onChange={set("folder")}>{FOLDERS.map((x) => <option key={x.n} value={x.n}>{x.n} {x.name}</option>)}</select></label>
        {field("note", "Note")}
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-signal-soft px-3 py-2 font-medium text-signal-dark">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Saving..." : "File this title"}</button>
        <button type="button" className="btn" onClick={() => router.push("/titles")}>Cancel</button>
      </div>
    </form>
  );
}
