"use client";
// Charts drawn with plain SVG (no chart package): collections bars with an expected line, and a portfolio ring.
import { useMemo, useState } from "react";
import { dollars } from "@/lib/bhph/money";
import { dayShort } from "@/lib/bhph/money";

export type Point = { day: string; collectedCents: number; expectedCents: number };

const compact = (c: number) => (c >= 100_000 ? `$${(c / 100_000).toFixed(c >= 1_000_000 ? 0 : 1)}k` : `$${Math.round(c / 100)}`);
function nice(max: number) {
  if (max <= 0) return 10_000;
  const mag = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= max) return m * mag;
  return max;
}

/** Collected (bars) against expected (line). More than 45 days are added up by week so the bars stay readable. */
export function CollectionsChart({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const data = useMemo(() => {
    if (points.length <= 45) return points.map((p) => ({ ...p, label: dayShort(p.day) }));
    const out: (Point & { label: string })[] = [];
    for (let i = 0; i < points.length; i += 7) {
      const w = points.slice(i, i + 7);
      out.push({ day: w[0].day, collectedCents: w.reduce((t, p) => t + p.collectedCents, 0), expectedCents: w.reduce((t, p) => t + p.expectedCents, 0), label: `Week of ${dayShort(w[0].day)}` });
    }
    return out;
  }, [points]);
  const W = 720, H = 260, L = 48, R = 12, T = 12, B = 28;
  const max = nice(Math.max(...data.map((d) => Math.max(d.collectedCents, d.expectedCents)), 0));
  const iw = W - L - R, ih = H - T - B;
  const step = iw / Math.max(data.length, 1);
  const bw = Math.max(2, Math.min(28, step * 0.62));
  const y = (c: number) => T + ih - (c / max) * ih;
  const x = (i: number) => L + step * i + step / 2;
  const hasExpected = data.some((d) => d.expectedCents > 0);
  const any = data.some((d) => d.collectedCents > 0 || d.expectedCents > 0);
  const line = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.expectedCents).toFixed(1)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = Math.ceil(data.length / 7);
  const h = hover != null ? data[hover] : null;

  return (
    <div className="relative">
      {!any && <p className="absolute inset-0 z-10 grid place-items-center text-sm text-[var(--f-muted)]">No payments or scheduled payments in this range yet.</p>}
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Collections by day compared with what was expected" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(max * t)} y2={y(max * t)} stroke="#e5e7eb" strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={L - 8} y={y(max * t) + 4} textAnchor="end" fontSize="11" fill="#667085">{compact(max * t)}</text>
          </g>
        ))}
        {data.map((d, i) => (
          <g key={d.day} onMouseEnter={() => setHover(i)}>
            <rect x={L + step * i} y={T} width={step} height={ih} fill="transparent" />
            {d.collectedCents > 0 && <rect x={x(i) - bw / 2} y={y(d.collectedCents)} width={bw} height={Math.max(1, T + ih - y(d.collectedCents))} rx={Math.min(3, bw / 3)} fill="#16865c" opacity={hover == null || hover === i ? 1 : 0.45} />}
            {i % labelEvery === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#667085">{d.label.replace("Week of ", "")}</text>}
          </g>
        ))}
        {data.some((d) => d.expectedCents > 0) && <path d={line} fill="none" stroke="#b54708" strokeWidth="1.75" strokeDasharray="5 4" strokeLinejoin="round" />}
        {h && <line x1={x(hover!)} x2={x(hover!)} y1={T} y2={T + ih} stroke="#98a2b3" strokeDasharray="2 3" />}
      </svg>
      {h && (
        <div className="pointer-events-none absolute z-20 rounded-lg border border-[var(--f-line)] bg-white px-3 py-2 text-[13px] shadow-[0_8px_24px_-6px_rgba(16,24,40,0.2)]"
          style={{ left: `${Math.min(78, Math.max(2, (x(hover!) / W) * 100 - 10))}%`, top: 4 }}>
          <p className="font-semibold">{h.label}</p>
          <p className="num text-[var(--f-green)]">Collected {dollars(h.collectedCents)}</p>
          {hasExpected && <p className="num text-[var(--f-amber)]">Expected {dollars(h.expectedCents)}</p>}
        </div>
      )}
      <div className="mt-2 flex items-center gap-5 text-[13px] text-[var(--f-muted)]">
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-[#16865c]" />Collected</span>
        {hasExpected && <span className="flex items-center gap-2"><span className="h-0 w-4 border-t-2 border-dashed border-[#b54708]" />Expected</span>}
      </div>
    </div>
  );
}

const COLORS = { current: "#16865c", soon: "#f79009", late: "#d92d20", hold: "#6941c6" } as const;

/** The portfolio ring: how many open accounts are current, due soon, past due, or on hold. */
export function PortfolioRing({ slices }: { slices: { id: keyof typeof COLORS; label: string; count: number }[] }) {
  const total = slices.reduce((t, s) => t + s.count, 0);
  const r = 62, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div>
      <div className="relative mx-auto size-[168px]">
        <svg viewBox="0 0 160 160" className="size-full -rotate-90" role="img" aria-label={`${total} open accounts by status`}>
          <circle cx="80" cy="80" r={r} fill="none" stroke="#f2f4f7" strokeWidth="16" />
          {total > 0 && slices.filter((s) => s.count > 0).map((s) => {
            const len = (s.count / total) * c;
            const gap = slices.filter((x) => x.count > 0).length > 1 ? 3 : 0;
            const el = <circle key={s.id} cx="80" cy="80" r={r} fill="none" stroke={COLORS[s.id]} strokeWidth="16" strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-offset} />;
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <p className="num text-3xl font-semibold leading-none">{total}</p>
          <p className="mt-1 text-[12px] text-[var(--f-muted)]">open accounts</p>
        </div>
      </div>
      <ul className="mt-5 space-y-2.5">
        {slices.map((s) => (
          <li key={s.id} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2.5"><span className="size-2.5 rounded-full" style={{ background: COLORS[s.id] }} />{s.label}</span>
            <span className="num font-medium">{s.count}<span className="ml-2 text-[var(--f-muted)]">{total ? `${Math.round((s.count / total) * 100)}%` : "0%"}</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A thin progress bar (repaid so far). */
export function Progress({ pct, label }: { pct: number; label?: string }) {
  const p = Math.max(0, Math.min(100, pct));
  return (
    <div role="progressbar" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? "Repaid"} className="h-2 w-full overflow-hidden rounded-full bg-[#eaecf0]">
      <div className="h-full rounded-full bg-[var(--f-green)] transition-[width] duration-500" style={{ width: `${p}%` }} />
    </div>
  );
}

/** Horizontal share bars: a label, a bar sized against the biggest value, and the amount. */
export function ShareBars({ rows, empty }: { rows: { label: string; value: string; cents: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.cents));
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-[var(--f-muted)]">{empty}</p>;
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex justify-between text-sm"><span>{r.label}</span><span className="num font-medium">{r.value}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-[#eef0f3]"><div className="h-full rounded-full bg-[#344054]" style={{ width: `${Math.max(2, (r.cents / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
