"use client";
// Analytics → Keep or drop?: one row per lead source with what it brought in, what it cost, and a plain call.
// The monthly cost of each source is typed in right here (owners and managers), so the cost per lead and per sale work out.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveSourceCostsAction } from "@/app/actions";
import type { SourceRow } from "@/lib/crm/source-verdict";

const TONE = {
  keep: { chip: "bg-go text-white", bar: "#12a150" },
  watch: { chip: "bg-sun-soft text-[#8a5300]", bar: "#f08c00" },
  drop: { chip: "bg-signal text-white", bar: "#d7163b" },
  early: { chip: "bg-paper text-muted ring-1 ring-line", bar: "#c3cadb" },
} as const;
const money = (n: number | null) => (n === null ? "n/a" : `$${Math.round(n).toLocaleString("en-US")}`);

export default function SourcesReport({ rows, costs, canEdit, rangeLabel, color }: {
  rows: SourceRow[]; costs: Record<string, number>; canEdit: boolean; rangeLabel: string; color: Record<string, string>;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.source, costs[r.source] ? String(costs[r.source]) : ""])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const changed = rows.some((r) => (draft[r.source] ?? "") !== (costs[r.source] ? String(costs[r.source]) : ""));
  const save = () => start(async () => {
    const r = await saveSourceCostsAction({ ...Object.fromEntries(Object.entries(costs).map(([k, v]) => [k, String(v)])), ...draft });
    setMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });
  const totals = { keep: rows.filter((r) => r.verdict.tone === "keep").length, watch: rows.filter((r) => r.verdict.tone === "watch").length, drop: rows.filter((r) => r.verdict.tone === "drop").length };

  if (!rows.length) return <p className="panel max-w-5xl p-6 text-muted">No leads in this date range yet.</p>;
  return (
    <div className="max-w-5xl">
      <div className="panel mb-5 p-5">
        <p className="text-[15px]">
          <span className="font-semibold">{rangeLabel}:</span>{" "}
          {totals.keep > 0 && <span className="font-semibold text-go">{totals.keep} to keep</span>}
          {totals.watch > 0 && <>{totals.keep ? ", " : ""}<span className="font-semibold text-[#8a5300]">{totals.watch} to watch</span></>}
          {totals.drop > 0 && <>{totals.keep || totals.watch ? ", " : ""}<span className="font-semibold text-signal">{totals.drop} to think about dropping</span></>}
          {!totals.keep && !totals.watch && !totals.drop && <span className="text-muted">not enough leads yet to call any source.</span>}
        </p>
        <p className="mt-1 text-sm text-muted">
          Counted by person (not email), using each customer&apos;s &ldquo;Heard about us&rdquo;. <b>Answered</b> means they texted or emailed back, <b>Visits</b> means they got an appointment, <b>Sales</b> means they were marked purchased.
          Type in what each source costs a month to see the cost per lead and per sale. The Everything range is best for these calls; a week is too short.
        </p>
      </div>

      <ul className="grid gap-3">
        {rows.map((r) => {
          const t = TONE[r.verdict.tone];
          return (
            <li key={r.source} className="panel relative overflow-hidden p-4 pl-5">
              <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: t.bar }} />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span aria-hidden className="size-3 rounded-full" style={{ background: color[r.source] ?? "#8792ad" }} />
                <h3 className="text-[17px] font-bold">{r.source}</h3>
                <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold ${t.chip}`}>{r.verdict.label}</span>
              </div>
              <p className="mt-1 text-[15px]">{r.verdict.why}</p>
              <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-2 text-sm sm:grid-cols-6">
                <div><dt className="text-muted">People</dt><dd className="text-lg font-bold">{r.people}</dd></div>
                <div><dt className="text-muted">Answered</dt><dd className="text-lg font-bold">{r.answeredPct}%</dd></div>
                <div><dt className="text-muted">Visits</dt><dd className="text-lg font-bold">{r.visits}</dd></div>
                <div><dt className="text-muted">Sales</dt><dd className="text-lg font-bold">{r.sold}</dd></div>
                <div><dt className="text-muted">Per lead</dt><dd className="text-lg font-bold">{money(r.costPerLead)}</dd></div>
                <div><dt className="text-muted">Per sale</dt><dd className="text-lg font-bold">{money(r.costPerSale)}</dd></div>
              </dl>
              {r.source !== "Not known" && (
                <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
                  Costs a month
                  <span className="relative">
                    <span aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted">$</span>
                    <input className="input mt-0 h-9 w-28 pl-6" inputMode="numeric" disabled={!canEdit} value={draft[r.source] ?? ""} placeholder="0 = free"
                      onChange={(e) => { setDraft({ ...draft, [r.source]: e.target.value.replace(/[^\d]/g, "").slice(0, 6) }); setMsg(null); }} aria-label={`What ${r.source} costs a month`} />
                  </span>
                </label>
              )}
            </li>
          );
        })}
      </ul>

      {canEdit && (
        <div className="sticky bottom-0 -mx-1 mt-4 flex items-center gap-3 border-t border-line bg-paper/95 px-1 py-3 backdrop-blur">
          <button type="button" className="btn btn-red" disabled={pending || !changed} onClick={save}>{pending ? "Saving…" : "Save costs"}</button>
          {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-go" : "text-signal"}`}>{msg.text}</p>}
        </div>
      )}
    </div>
  );
}
