"use client";
// The list of paper titles: search by last 6, stock number, make or year, and filter by folder or "out".
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { importTitlesAction } from "@/app/bhph-actions";
import { FOLDERS, folderName } from "@/lib/bhph/titles-core";

export type TitleRow = {
  id: string; vinEnding: string; year: number | null; make: string | null; model: string | null; state: string | null; stockNumber: string | null;
  folder: number; note: string | null; checkedOutTo: string | null; outDays: number | null; releasedOn: string | null; loanCustomer: string | null;
};
type Filter = "all" | "out" | "released" | number;

export default function TitlesView({ rows, outTooLongDays }: { rows: TitleRow[]; outTooLongDays: number }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "released" ? !r.releasedOn : r.releasedOn) return false;
      if (filter === "out" && !r.checkedOutTo) return false;
      if (typeof filter === "number" && r.folder !== filter) return false;
      if (!t) return true;
      return [r.vinEnding, r.stockNumber, r.make, r.model, r.year, r.note, r.checkedOutTo, r.loanCustomer].some((v) => String(v ?? "").toLowerCase().includes(t));
    });
  }, [rows, q, filter]);

  const count = (f: Filter) => rows.filter((r) => (f === "released" ? r.releasedOn : !r.releasedOn) && (f === "out" ? r.checkedOutTo : typeof f === "number" ? r.folder === f : true)).length;
  const tabs: [Filter, string][] = [["all", "All"], ["out", "Checked out"], ...FOLDERS.map((f) => [f.n, `${f.n} ${f.name}`] as [Filter, string]), ["released", "Released"]];

  const onFile = (f: File | undefined) => {
    if (!f) return;
    f.text().then((text) => start(async () => {
      const r = await importTitlesAction(text);
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Done.") : r.error });
      if (r.ok) router.refresh();
      if (file.current) file.current.value = "";
    }));
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <input className="input !mt-0 w-full max-w-sm" type="search" placeholder="Last 6 of VIN, stock number, make, year" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search titles" autoFocus />
        <Link href="/titles/new" className="btn">+ Add title</Link>
        <label className="btn cursor-pointer">
          {pending ? "Importing..." : "Import titles file"}
          <input ref={file} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} disabled={pending} />
        </label>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 rounded-lg px-3 py-2 font-medium ${msg.ok ? "bg-go-soft text-go" : "bg-signal-soft text-signal-dark"}`}>{msg.text}</p>}
      <div role="tablist" aria-label="Filter titles" className="mt-4 flex flex-wrap gap-2">
        {tabs.map(([id, label]) => (
          <button key={String(id)} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={`btn btn-sm ${filter === id ? "btn-primary" : ""}`}>{label} ({count(id)})</button>
        ))}
      </div>
      <div className="panel mt-3 overflow-x-auto">
        {shown.length === 0 ? <p className="p-5 text-muted">{rows.length === 0 ? "No titles filed yet. Use Import titles file, or Add title." : "No titles match."}</p> : (
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="border-b border-line text-sm text-muted"><tr>
              <th className="px-4 py-2.5 font-semibold">Last 6</th><th className="px-4 py-2.5 font-semibold">Car</th><th className="px-4 py-2.5 font-semibold">Stock</th>
              <th className="px-4 py-2.5 font-semibold">Folder</th><th className="px-4 py-2.5 font-semibold">Where it is</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.id} className="hover:bg-paper">
                  <td className="px-4 py-2.5"><Link href={`/titles/${r.id}`} className="font-mono text-lg font-semibold tracking-wide text-azure hover:underline">{r.vinEnding}</Link></td>
                  <td className="px-4 py-2.5">{[r.year, r.make, r.model].filter(Boolean).join(" ") || "Unknown car"}{r.state ? <span className="text-muted">, {r.state}</span> : null}{r.note ? <span className="block text-sm text-muted">{r.note}</span> : null}</td>
                  <td className="px-4 py-2.5">{r.stockNumber ?? ""}</td>
                  <td className="px-4 py-2.5">{r.folder} {folderName(r.folder)}{r.loanCustomer ? <span className="block text-sm text-muted">Loan: {r.loanCustomer}</span> : null}</td>
                  <td className="px-4 py-2.5">
                    {r.releasedOn ? <span className="text-muted">Released {r.releasedOn}</span>
                      : r.checkedOutTo ? <span className={`font-semibold ${(r.outDays ?? 0) > outTooLongDays ? "text-signal-dark" : ""}`}>Out with {r.checkedOutTo}{r.outDays != null ? ` (${r.outDays === 0 ? "today" : `${r.outDays} day${r.outDays === 1 ? "" : "s"}`})` : ""}</span>
                      : <span className="text-muted">In the box</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-3 text-sm text-muted">Folders are sorted by last 6, lowest in front. When a title goes out, put a sheet in its place with the name and date. Never punch, staple or write on a title.</p>
    </div>
  );
}
