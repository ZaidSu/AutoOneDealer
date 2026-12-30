"use client";
// The list of paper titles: search by last 6, stock number, make or year, and filter by folder or "out".
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { importTitlesAction } from "@/app/bhph-actions";
import Badge from "@/components/fin/Badge";
import Icon from "@/components/fin/Icon";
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
    <div className="f-card">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[240px] flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-[#98a2b3]" />
          <input className="input !mt-0 !pl-10" type="search" placeholder="Last 6 of VIN, stock number, make, year" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search titles" />
        </div>
        <label className="btn cursor-pointer">
          {pending ? "Importing..." : "Import titles file"}
          <input ref={file} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} disabled={pending} />
        </label>
        <a href="/api/bhph/export/titles" className="btn" download><Icon name="download" className="size-4" />Export</a>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mx-4 mb-3 rounded-lg px-3 py-2 text-sm font-medium ${msg.ok ? "bg-[var(--f-green-soft)] text-[var(--f-green)]" : "bg-[var(--f-red-soft)] text-[var(--f-red-text)]"}`}>{msg.text}</p>}
      <div role="tablist" aria-label="Filter titles" className="f-tabs overflow-x-auto px-4">
        {tabs.map(([id, label]) => (
          <button key={String(id)} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className="whitespace-nowrap">{label}<span className="f-count">{count(id)}</span></button>
        ))}
      </div>
      {shown.length === 0 ? <p className="px-6 py-12 text-center text-[var(--f-muted)]">{rows.length === 0 ? "No titles filed yet. Use Import titles file, or Add title." : "No titles match."}</p> : (
        <div className="overflow-x-auto">
          <table className="f-table min-w-[720px]">
            <thead><tr><th>Last 6</th><th>Vehicle</th><th>Stock</th><th>Folder</th><th>Where it is</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="f-row">
                  <td><Link href={`/titles/${r.id}`} className="font-mono text-[15px] font-semibold tracking-wide hover:underline">{r.vinEnding}</Link></td>
                  <td>{[r.year, r.make, r.model].filter(Boolean).join(" ") || "Unknown vehicle"}{r.state ? <span className="text-[var(--f-muted)]">, {r.state}</span> : null}{r.note ? <span className="block text-[13px] text-[var(--f-muted)]">{r.note}</span> : null}</td>
                  <td>{r.stockNumber ?? ""}</td>
                  <td>{r.folder} {folderName(r.folder)}{r.loanCustomer ? <span className="block text-[13px] text-[var(--f-muted)]">Account: {r.loanCustomer}</span> : null}</td>
                  <td>
                    {r.releasedOn ? <Badge tone="paid">Released {r.releasedOn}</Badge>
                      : r.checkedOutTo ? <Badge tone={(r.outDays ?? 0) > outTooLongDays ? "late" : "soon"}>Out with {r.checkedOutTo}{r.outDays != null ? ` · ${r.outDays === 0 ? "today" : `${r.outDays}d`}` : ""}</Badge>
                      : <Badge tone="good">In the box</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-[var(--f-line)] px-4 py-3 text-[13px] text-[var(--f-muted)]">Folders are sorted by last 6, lowest in front. When a title goes out, put a sheet in its place with the name and date. Never punch, staple or write on a title.</p>
    </div>
  );
}
