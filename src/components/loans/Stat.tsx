// A number card for the top of a page: a colored edge, a small label, a big number.
const EDGE = { red: "#e03131", amber: "#f59f00", green: "#2f8a5b", blue: "#4573d2", grey: "#6d6e6f", purple: "#8d6cd9" } as const;

export default function Stat({ label, value, note, tone = "grey" }: { label: string; value: string; note?: string; tone?: keyof typeof EDGE }) {
  return (
    <div className="relative overflow-hidden rounded-xl bg-white p-4 shadow-card ring-1 ring-line">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: EDGE[tone] }} />
      <p className="pl-1.5 text-[13px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 pl-1.5 text-[28px] font-semibold leading-tight tabular-nums">{value}</p>
      {note && <p className="pl-1.5 text-sm text-muted">{note}</p>}
    </div>
  );
}
