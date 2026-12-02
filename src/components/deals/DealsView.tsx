"use client";
// Deals: Board (drag a deal between Working, Pending, Done deal and Dead deal), List, and Dashboard (the numbers), and a side
// panel to add or change a deal. Funding (Not funded / On hold / Funded) fills in by itself from Westlake's funding emails.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { deleteDealAction, moveDealAction, saveDealAction } from "@/app/actions";
import { dealTotals, FUNDING, fundingStyle, LENDERS, positionBetween, STAGES, usd, type Deal, type DealInput, type StageId } from "@/lib/deals/rules";
import { labelColor } from "@/lib/utils/labelColors";

type Rep = { id: number; name: string };
type View = "board" | "list" | "dashboard";
type FundingFilter = "all" | "notfunded" | "hold" | "funded";

const shortDate = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" }) : "");

export default function DealsView({ initial, reps, startView, startNew }: { initial: Deal[]; reps: Rep[]; startView: View; startNew: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [view, setView] = useState<View>(startView);
  const [editing, setEditing] = useState<Deal | "new" | null>(startNew ? "new" : null);
  const [newStage, setNewStage] = useState<StageId>("working");
  const [filter, setFilter] = useState<FundingFilter>("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [, start] = useTransition();
  useEffect(() => setItems(initial), [initial]);
  const repName = (id: number | null) => reps.find((r) => r.id === id)?.name ?? null;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((d) => {
      if (filter === "notfunded" && !(d.funding === "waiting" || d.funding === "hold")) return false;
      if (filter === "hold" && d.funding !== "hold") return false;
      if (filter === "funded" && d.funding !== "funded") return false;
      if (q && ![d.customerName, d.vehicle, d.vin, d.appNumber, d.phone, d.lender].some((v) => String(v ?? "").toLowerCase().includes(q))) return false;
      return true;
    });
  }, [items, filter, query]);
  const byStage = useMemo(() => {
    const m = new Map<StageId, Deal[]>(STAGES.map((s) => [s.id, []]));
    for (const d of [...shown].sort((x, y) => x.position - y.position || x.id - y.id)) m.get(d.stage)?.push(d);
    return m;
  }, [shown]);

  const changeView = (v: View) => {
    setView(v);
    const url = new URL(window.location.href);
    url.searchParams.set("view", v);
    url.searchParams.delete("new");
    window.history.replaceState(null, "", url.toString());
  };

  /** Drag and drop. Shows at once; puts it back if saving fails. */
  const move = (id: number, stage: StageId, beforeId: number | null, afterId: number | null) => {
    const before = items;
    const list = byStage.get(stage) ?? [];
    const pos = (x: number | null) => list.find((d) => d.id === x)?.position ?? null;
    let position = positionBetween(pos(beforeId), pos(afterId));
    if (beforeId === null && afterId === null) position = positionBetween(list.filter((d) => d.id !== id).at(-1)?.position ?? null, null);
    setItems(items.map((d) => (d.id === id ? { ...d, stage, position, stageAt: d.stage === stage ? d.stageAt : Date.now() } : d)));
    setError("");
    start(async () => {
      const r = await moveDealAction(id, stage, beforeId, afterId);
      if (!r.ok) { setItems(before); setError(r.error); } else router.refresh();
    });
  };

  const t = dealTotals(items);
  const filters: { id: FundingFilter; label: string; n?: number }[] = [
    { id: "all", label: "All deals" },
    { id: "notfunded", label: "Not funded", n: t.awaiting },
    { id: "hold", label: "On hold", n: t.onHold.length },
    { id: "funded", label: "Funded", n: t.funded },
  ];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav data-tour="deals-views" aria-label="View" className="segmented">
          {(["board", "list", "dashboard"] as View[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => changeView(v)}>{v === "board" ? "Board" : v === "list" ? "List" : "Dashboard"}</button>
          ))}
        </nav>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { setNewStage("working"); setEditing("new"); }}>
          <span aria-hidden className="text-lg leading-none">+</span> Add deal
        </button>
      </div>
      {view !== "dashboard" && (
        <div data-tour="deals-filters" className="mb-4 flex flex-wrap items-center gap-2">
          <div className="choice-row" role="group" aria-label="Funding">
            {filters.map((f) => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label}{f.n ? <span className={`ml-1.5 rounded-full px-1.5 text-xs font-semibold ${f.id === "hold" ? "bg-[#fbdcdc] text-[#a12020]" : "bg-black/[0.06]"}`}>{f.n}</span> : null}
              </button>
            ))}
          </div>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a name, car, VIN or app #" aria-label="Find a deal" className="input mt-0 h-9 w-full max-w-xs" />
        </div>
      )}
      {error && <p role="alert" className="mb-3 rounded-md bg-signal-soft px-3 py-2 text-[15px] font-medium text-signal">{error}</p>}
      {t.onHold.length > 0 && view !== "dashboard" && filter !== "hold" && (
        <button type="button" onClick={() => setFilter("hold")} className="mb-4 flex w-full items-start gap-3 rounded-lg border border-[#f1b8b8] bg-[#fdf0f0] px-4 py-3 text-left hover:bg-[#fbe6e6]">
          <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-[#d63b3b] text-sm font-bold text-white">!</span>
          <span>
            <span className="block font-semibold text-[#a12020]">{t.onHold.length === 1 ? "1 deal has its funding on hold" : `${t.onHold.length} deals have their funding on hold`}</span>
            <span className="block text-sm text-[#7d2a2a]">{t.onHold.slice(0, 3).map((d) => `${d.customerName}${d.holdReason ? `: ${d.holdReason.split(" - ")[0]}` : ""}`).join(" · ")}{t.onHold.length > 3 ? " …" : ""}</span>
          </span>
        </button>
      )}

      {view === "board" && <Board byStage={byStage} repName={repName} onOpen={setEditing} onMove={move} onAdd={(s) => { setNewStage(s); setEditing("new"); }} />}
      {view === "list" && <ListView byStage={byStage} repName={repName} onOpen={setEditing} onAdd={(s) => { setNewStage(s); setEditing("new"); }} />}
      {view === "dashboard" && <Dashboard items={items} repName={repName} onOpen={setEditing} />}

      {editing && (
        <Editor
          item={editing === "new" ? null : editing} stage={newStage} reps={reps}
          onClose={() => { setEditing(null); if (startNew) { const url = new URL(window.location.href); url.searchParams.delete("new"); window.history.replaceState(null, "", url.toString()); } }}
          onSaved={(saved) => { setItems((list) => (list.some((d) => d.id === saved.id) ? list.map((d) => (d.id === saved.id ? saved : d)) : [...list, saved])); setEditing(null); router.refresh(); }}
          onDeleted={(id) => { setItems((list) => list.filter((d) => d.id !== id)); setEditing(null); router.refresh(); }}
        />
      )}
    </div>
  );
}

// ---------- Small pieces ----------

function Funding({ d }: { d: Pick<Deal, "funding" | "holdReason"> }) {
  if (d.funding === "none") return null;
  const f = fundingStyle(d.funding);
  return <span className="pill" style={{ background: f.bg, color: f.fg }} title={d.funding === "hold" && d.holdReason ? d.holdReason : f.label}>{f.short}</span>;
}
function Person({ name, size = 24 }: { name: string | null; size?: number }) {
  if (!name) return (
    <span aria-label="No salesperson" title="No salesperson" className="grid shrink-0 place-items-center rounded-full border border-dashed border-[#9a9b9d] text-[#9a9b9d]" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="9" r="3.5" /><path d="M5.5 19c1-3.3 3.5-5 6.5-5s5.5 1.7 6.5 5" /></svg>
    </span>
  );
  const c = labelColor(name);
  return <span title={name} className="grid shrink-0 place-items-center rounded-full text-[11px] font-semibold" style={{ width: size, height: size, background: c.bg, color: c.fg }}>{name.slice(0, 2).toUpperCase()}</span>;
}

// ---------- Board ----------

function Board({ byStage, repName, onOpen, onMove, onAdd }: {
  byStage: Map<StageId, Deal[]>; repName: (id: number | null) => string | null;
  onOpen: (d: Deal) => void; onMove: (id: number, s: StageId, before: number | null, after: number | null) => void; onAdd: (s: StageId) => void;
}) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ stage: StageId; index: number } | null>(null);
  const indexAt = (e: React.DragEvent, stage: StageId) => {
    const cards = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[data-card]")].filter((c) => c.dataset.id !== String(dragId));
    const i = cards.findIndex((c) => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    return { stage, index: i === -1 ? cards.length : i };
  };
  const finish = (stage: StageId) => {
    if (dragId === null || !drop) return;
    const list = (byStage.get(stage) ?? []).filter((d) => d.id !== dragId);
    onMove(dragId, stage, list[drop.index - 1]?.id ?? null, list[drop.index]?.id ?? null);
    setDragId(null); setDrop(null);
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10">
      <div data-tour="deals-board" className="flex min-w-max gap-4">
        {STAGES.map((s) => {
          const list = byStage.get(s.id) ?? [];
          const others = list.filter((d) => d.id !== dragId);
          return (
            <section key={s.id} aria-label={s.label} className="flex w-[280px] shrink-0 flex-col rounded-xl bg-[#f3f3f2] p-2"
              onDragOver={(e) => { if (dragId === null) return; e.preventDefault(); setDrop(indexAt(e, s.id)); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop((d) => (d?.stage === s.id ? null : d)); }}
              onDrop={(e) => { e.preventDefault(); finish(s.id); }}>
              <h2 className="flex items-center gap-2 px-2 pb-2 pt-1 text-[15px] font-semibold">
                <span aria-hidden className="size-2.5 rounded-full" style={{ background: s.color }} />{s.label} <span className="font-normal text-muted">{list.length}</span>
              </h2>
              <ul className="grid gap-2">
                {list.map((d) => (
                  <li key={d.id}>
                    {drop?.stage === s.id && dragId !== d.id && others.indexOf(d) === drop.index && <span aria-hidden className="mb-2 block h-1 rounded-full bg-azure" />}
                    <article data-card data-id={d.id} draggable onDragStart={(e) => { setDragId(d.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(d.id)); }}
                      onDragEnd={() => { setDragId(null); setDrop(null); }}
                      onClick={() => onOpen(d)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(d); }} tabIndex={0} role="button" aria-label={`${d.customerName}. Open to change it.`}
                      className={`cursor-pointer rounded-lg border bg-white p-3 shadow-[0_1px_2px_rgba(30,31,33,0.06)] transition-shadow hover:shadow-[0_3px_10px_-4px_rgba(30,31,33,0.25)] ${d.funding === "hold" ? "border-[#f1b8b8]" : "border-line hover:border-[#d5d5d4]"} ${dragId === d.id ? "opacity-40" : ""}`}>
                      <h3 className={`text-[15px] font-medium leading-snug ${d.stage === "dead" ? "text-muted line-through decoration-[#b8b8b7]" : ""}`}>{d.customerName}</h3>
                      {d.vehicle && <p className="mt-0.5 truncate text-[13px] text-muted">{d.vehicle}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Funding d={d} />
                        {d.lender && <span className="pill bg-[#ececeb] text-[#55524f]">{d.lender}</span>}
                        {d.netCheck !== null && <span className="text-[13px] tabular-nums text-muted">{usd(d.netCheck)}</span>}
                      </div>
                      {d.funding === "hold" && d.holdReason && <p className="mt-2 text-[13px] leading-snug text-[#a12020]">{d.holdReason.split(" - ")[0]}</p>}
                      <div className="mt-2 flex items-center gap-2 text-[13px] text-muted">
                        <Person name={repName(d.repId)} size={22} />
                        <span>{d.funding === "funded" && d.fundedAt ? `Funded ${shortDate(d.fundedAt)}` : shortDate(d.stageAt)}</span>
                      </div>
                    </article>
                  </li>
                ))}
                {drop?.stage === s.id && drop.index >= others.length && <li aria-hidden><span className="block h-1 rounded-full bg-azure" /></li>}
              </ul>
              <button type="button" onClick={() => onAdd(s.id)} className="mt-2 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[15px] text-muted hover:bg-black/[0.04] hover:text-ink"><span aria-hidden className="text-lg leading-none">+</span> Add deal</button>
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ---------- List ----------

function ListView({ byStage, repName, onOpen, onAdd }: { byStage: Map<StageId, Deal[]>; repName: (id: number | null) => string | null; onOpen: (d: Deal) => void; onAdd: (s: StageId) => void }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[900px] border-collapse text-left text-[15px]">
        <thead>
          <tr className="border-b border-line text-[13px] text-muted">
            <th className="px-4 py-2 font-medium">Customer</th>
            <th className="border-l border-line px-3 py-2 font-medium">Car</th>
            <th className="w-40 border-l border-line px-3 py-2 font-medium">Salesperson</th>
            <th className="w-32 border-l border-line px-3 py-2 font-medium">Lender</th>
            <th className="w-32 border-l border-line px-3 py-2 font-medium">Funding</th>
            <th className="w-32 border-l border-line px-3 py-2 text-right font-medium">Net check</th>
          </tr>
        </thead>
        {STAGES.map((s) => {
          const list = byStage.get(s.id) ?? [];
          const net = list.reduce((n, d) => n + (d.netCheck ?? 0), 0);
          const isClosed = closed[s.id];
          return (
            <tbody key={s.id}>
              <tr>
                <td colSpan={6} className="px-2 pb-1 pt-4">
                  <button type="button" onClick={() => setClosed({ ...closed, [s.id]: !isClosed })} aria-expanded={!isClosed} className="flex items-center gap-1.5 rounded px-2 py-1 text-base font-semibold hover:bg-paper">
                    <span aria-hidden className={`text-xs transition-transform ${isClosed ? "-rotate-90" : ""}`}>▼</span>
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: s.color }} />{s.label} <span className="font-normal text-muted">{list.length}</span>
                  </button>
                </td>
              </tr>
              {!isClosed && list.map((d) => (
                <tr key={d.id} onClick={() => onOpen(d)} className="cursor-pointer border-t border-line hover:bg-[#fafaf9]">
                  <td className="px-4 py-2"><span className={d.stage === "dead" ? "text-muted line-through decoration-[#b8b8b7]" : "font-medium"}>{d.customerName}</span></td>
                  <td className="border-l border-line px-3 py-2 text-sm">{d.vehicle ?? ""}</td>
                  <td className="border-l border-line px-3 py-2"><span className="flex items-center gap-2"><Person name={repName(d.repId)} /><span className="truncate text-sm">{repName(d.repId) ?? ""}</span></span></td>
                  <td className="border-l border-line px-3 py-2 text-sm">{d.lender ?? ""}</td>
                  <td className="border-l border-line px-3 py-2"><Funding d={d} /></td>
                  <td className="border-l border-line px-3 py-2 text-right tabular-nums">{usd(d.netCheck)}</td>
                </tr>
              ))}
              {!isClosed && (
                <tr className="border-t border-line">
                  <td className="px-4 py-1.5"><button type="button" onClick={() => onAdd(s.id)} className="text-sm text-muted hover:text-ink">+ Add deal</button></td>
                  <td colSpan={4} />
                  <td className="px-3 py-1.5 text-right text-sm text-muted"><span className="mr-2 text-xs">SUM</span><span className="font-medium tabular-nums text-ink">{usd(net)}</span></td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

// ---------- Dashboard ----------

function Dashboard({ items, repName, onOpen }: { items: Deal[]; repName: (id: number | null) => string | null; onOpen: (d: Deal) => void }) {
  const t = dealTotals(items);
  const maxStage = Math.max(1, ...t.byStage.map((s) => s.count));
  const maxRep = Math.max(1, ...t.byRep.map((r) => r.open + r.done));
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Widget title="Working and pending" value={String(t.open)} />
        <Widget title="Done deals" value={String(t.done)} />
        <Widget title="Done, not funded yet" value={String(t.awaiting)} warn={t.awaiting > 0} />
        <Widget title="Funded" value={String(t.funded)} note={t.fundedNet ? `${usd(t.fundedNet)} in net checks` : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Deals by stage</h2>
          <div className="mt-4 flex h-48 items-end gap-6 border-b border-line px-2">
            {t.byStage.map((s) => (
              <div key={s.id} className="flex flex-1 flex-col items-center justify-end gap-1">
                <span className="text-sm tabular-nums">{s.count}</span>
                <span className="w-full max-w-14 rounded-t" style={{ background: s.color, height: `${Math.max(2, (s.count / maxStage) * 150)}px` }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-6 px-2 text-center text-[13px] text-muted">{t.byStage.map((s) => <span key={s.id} className="flex-1">{s.label}</span>)}</div>
        </section>
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Funding</h2>
          <ul className="mt-3 grid gap-3">
            {t.byFunding.map((f) => (
              <li key={f.id} className="flex items-center gap-3">
                <span className="pill w-28 justify-center" style={{ background: f.bg, color: f.fg }}>{f.label}</span>
                <span className="text-2xl font-light tabular-nums">{f.count}</span>
                <span className="ml-auto text-sm tabular-nums text-muted">{f.net ? usd(f.net) : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Deals by salesperson</h2>
          {t.byRep.length === 0 ? <p className="mt-3 text-sm text-muted">No deals yet.</p> : (
            <ul className="mt-3 grid gap-2.5">
              {t.byRep.map((r) => (
                <li key={String(r.repId)} className="flex items-center gap-3">
                  <Person name={repName(r.repId)} />
                  <span className="w-28 truncate text-sm">{repName(r.repId) ?? "No one yet"}</span>
                  <span className="flex h-3 overflow-hidden rounded-full" style={{ width: `${((r.open + r.done) / maxRep) * 55}%` }}>
                    <span className="h-full bg-[#22775a]" style={{ flex: r.done }} title={`${r.done} done`} />
                    <span className="h-full bg-[#9fb8e8]" style={{ flex: r.open }} title={`${r.open} working or pending`} />
                  </span>
                  <span className="text-sm tabular-nums">{r.done} done{r.open ? ` · ${r.open} open` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel p-5">
          <h2 className="text-[15px] font-semibold">Funding on hold</h2>
          {t.onHold.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing on hold.</p> : (
            <ul className="mt-3 grid gap-2">
              {t.onHold.map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => onOpen(d)} className="w-full rounded-md px-2 py-1.5 text-left hover:bg-paper">
                    <span className="block font-medium">{d.customerName} <span className="font-normal text-muted">{d.netCheck !== null ? usd(d.netCheck) : ""}</span></span>
                    <span className="block text-sm text-[#a12020]">{d.holdReason ?? "On hold"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
function Widget({ title, value, warn, note }: { title: string; value: string; warn?: boolean; note?: string }) {
  return (
    <section className="panel px-5 py-4 text-center">
      <h2 className="text-left text-sm font-medium">{title}</h2>
      <p className={`mt-2 text-5xl font-light tabular-nums ${warn ? "text-[#a55a12]" : ""}`}>{value}</p>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </section>
  );
}

// ---------- Side panel: add or change a deal ----------

function Editor({ item, stage, reps, onClose, onSaved, onDeleted }: {
  item: Deal | null; stage: StageId; reps: Rep[]; onClose: () => void; onSaved: (d: Deal) => void; onDeleted: (id: number) => void;
}) {
  const [f, setF] = useState<DealInput>(() => item
    ? { customerName: item.customerName, phone: item.phone, vehicle: item.vehicle, vin: item.vin, stage: item.stage, funding: item.funding, lender: item.lender, appNumber: item.appNumber, amountFinanced: item.amountFinanced, netCheck: item.netCheck, holdReason: item.holdReason, repId: item.repId, notes: item.notes }
    : { customerName: "", phone: "", vehicle: "", vin: "", stage, funding: "none", lender: "", appNumber: "", amountFinanced: null, netCheck: null, holdReason: null, repId: null, notes: "" });
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const set = <K extends keyof DealInput>(k: K, v: DealInput[K]) => { setF({ ...f, [k]: v }); setMsg(""); };
  const save = () => start(async () => {
    const r = await saveDealAction(item?.id ?? null, f);
    if (!r.ok) { setMsg(r.error); return; }
    if (r.item) onSaved(r.item);
  });
  const remove = () => {
    if (!item || !window.confirm(`Delete the deal for ${item.customerName}? This can't be undone.`)) return;
    start(async () => { const r = await deleteDealAction(item.id); if (!r.ok) setMsg(r.error); else onDeleted(item.id); });
  };
  const moneyIn = (k: "amountFinanced" | "netCheck", label: string) => (
    <input className="input mt-0 h-9 w-40" inputMode="decimal" aria-label={label} placeholder="$0"
      value={f[k] ?? ""} onChange={(e) => set(k, (e.target.value.replace(/[^\d.]/g, "") || null) as unknown as number | null)} />
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div ref={panel} role="dialog" aria-modal aria-label={item ? "Change deal" : "New deal"} onClick={(e) => e.stopPropagation()}
        className="toast flex h-full w-full max-w-[560px] flex-col bg-white shadow-[-8px_0_30px_-10px_rgba(0,0,0,0.35)]">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stage">
            {STAGES.map((s) => (
              <button key={s.id} type="button" aria-pressed={f.stage === s.id} onClick={() => set("stage", s.id)}
                className={`h-8 rounded-md px-3 text-sm font-medium ring-1 transition-colors ${f.stage === s.id ? "text-white ring-transparent" : "text-ink ring-[#d5d5d4] hover:bg-paper"}`}
                style={f.stage === s.id ? { background: s.color } : undefined}>{s.label}</button>
            ))}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-xl text-muted hover:bg-paper">×</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <input value={f.customerName ?? ""} onChange={(e) => set("customerName", e.target.value)} maxLength={120} placeholder="Customer name" aria-label="Customer name"
            className="w-full rounded-md px-2 py-1.5 text-2xl font-semibold outline-none ring-1 ring-transparent hover:ring-line focus:ring-azure" />
          {item?.customerKey && <p className="mt-1 px-2 text-sm"><Link href={`/customers/${encodeURIComponent(item.customerKey)}`} className="font-medium text-azure hover:underline">Open customer</Link></p>}
          <dl className="mt-4 grid grid-cols-[130px_minmax(0,1fr)] items-center gap-x-3 gap-y-3 text-[15px]">
            <dt className="text-muted">Phone</dt>
            <dd><input className="input mt-0 h-9" value={f.phone ?? ""} onChange={(e) => set("phone", e.target.value)} placeholder="(214) 555-0123" aria-label="Phone" /></dd>
            <dt className="text-muted">Car</dt>
            <dd><input className="input mt-0 h-9" value={f.vehicle ?? ""} onChange={(e) => set("vehicle", e.target.value)} placeholder="2021 Honda Accord" aria-label="Car" /></dd>
            <dt className="text-muted">VIN</dt>
            <dd><input className="input mt-0 h-9 font-mono" value={f.vin ?? ""} onChange={(e) => set("vin", e.target.value.toUpperCase())} maxLength={17} placeholder="17 characters" aria-label="VIN" /></dd>
            <dt className="text-muted">Salesperson</dt>
            <dd><select className="input mt-0 h-9" value={f.repId ?? ""} onChange={(e) => set("repId", e.target.value ? Number(e.target.value) : null)}>
              <option value="">No one yet</option>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select></dd>
          </dl>
          <h3 className="mt-6 border-t border-line pt-4 text-sm font-semibold uppercase tracking-wide text-muted">Lender and funding</h3>
          <dl className="mt-3 grid grid-cols-[130px_minmax(0,1fr)] items-center gap-x-3 gap-y-3 text-[15px]">
            <dt className="text-muted">Lender</dt>
            <dd>
              <input className="input mt-0 h-9" list="deal-lenders" value={f.lender ?? ""} onChange={(e) => set("lender", e.target.value)} placeholder="Westlake, CPS, Cash…" aria-label="Lender" />
              <datalist id="deal-lenders">{LENDERS.map((l) => <option key={l} value={l} />)}</datalist>
            </dd>
            <dt className="text-muted">App #</dt>
            <dd><input className="input mt-0 h-9 w-48" value={f.appNumber ?? ""} onChange={(e) => set("appNumber", e.target.value)} placeholder="120553825" aria-label="Application number" /></dd>
            <dt className="text-muted">Funding</dt>
            <dd className="flex flex-wrap gap-1.5">
              {FUNDING.map((x) => (
                <button key={x.id} type="button" aria-pressed={f.funding === x.id} onClick={() => set("funding", x.id)}
                  className={`pill h-7 ring-2 ${f.funding === x.id ? "ring-ink/70" : "ring-transparent opacity-70 hover:opacity-100"}`}
                  style={x.bg ? { background: x.bg, color: x.fg } : { background: "#ececeb", color: "#55524f" }}>{x.id === "none" ? "No lender" : x.label}</button>
              ))}
            </dd>
            {f.funding === "hold" && <>
              <dt className="text-muted">Why on hold</dt>
              <dd><input className="input mt-0 h-9" value={f.holdReason ?? ""} onChange={(e) => set("holdReason", e.target.value)} placeholder="What the lender is waiting for" aria-label="Why on hold" /></dd>
            </>}
            <dt className="text-muted">Amount financed</dt>
            <dd>{moneyIn("amountFinanced", "Amount financed")}</dd>
            <dt className="text-muted">Net check</dt>
            <dd>{moneyIn("netCheck", "Net check")}</dd>
          </dl>
          {item?.fromEmail && <p className="mt-3 rounded-md bg-paper px-3 py-2 text-sm text-muted">Added from a {item.lender ?? "lender"} funding email. Funding updates by itself when the next email comes in.</p>}
          {item && item.funding === "funded" && item.fundedAt && <p className="mt-2 text-sm text-muted">Funded {new Date(item.fundedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.</p>}
          <label className="field mt-5">Notes
            <textarea className="input" rows={5} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} placeholder="Down payment, stips still needed, trade-in, anything to remember" />
          </label>
          {item && <p className="mt-3 text-sm text-faint">Added {new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}{item.createdBy ? ` by ${item.createdBy}` : ""}.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
          <button type="button" className="btn btn-primary" disabled={pending} onClick={save}>{pending ? "Saving…" : item ? "Save" : "Add deal"}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          {item && <button type="button" className="btn ml-auto text-signal" disabled={pending} onClick={remove}>Delete</button>}
          {msg && <p role="alert" className="w-full text-sm font-medium text-signal">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
