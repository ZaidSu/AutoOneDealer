import Icon from "./Icon";

/** A summary number: label, big amount, an icon chip, and a line of support. A comparison shows only when there is real data to compare. */
export default function Metric({ label, value, note, icon, tone = "neutral", delta }: {
  label: string; value: string; note?: string; icon: string; tone?: "neutral" | "good" | "late" | "soon"; delta?: { text: string; up: boolean } | null;
}) {
  const chip = { neutral: "bg-[#f2f4f7] text-[#475467]", good: "bg-[var(--f-green-soft)] text-[var(--f-green)]", late: "bg-[var(--f-red-soft)] text-[var(--f-red-text)]", soon: "bg-[var(--f-amber-soft)] text-[var(--f-amber)]" }[tone];
  return (
    <div className="f-card p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-[var(--f-muted)]">{label}</p>
        <span className={`grid size-9 place-items-center rounded-lg ${chip}`}><Icon name={icon} className="size-[18px]" /></span>
      </div>
      <p className="num mt-2 text-[28px] font-semibold leading-none tracking-tight">{value}</p>
      <p className="mt-2 flex items-center gap-2 text-[13px] text-[var(--f-muted)]">
        {delta && <span className={`font-medium ${delta.up ? "text-[var(--f-green)]" : "text-[var(--f-red-text)]"}`}>{delta.up ? "↑" : "↓"} {delta.text}</span>}
        {note}
      </p>
    </div>
  );
}
