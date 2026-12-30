import type { Tone } from "@/lib/bhph/loan-math";

// Color always comes with a word, never color alone.
const TONES: Record<Tone, string> = {
  good: "bg-go-soft text-go",
  soon: "bg-sun-soft text-[#8a5300]",
  late: "bg-signal-soft text-signal-dark",
  paid: "bg-paper text-muted ring-1 ring-line",
  hold: "bg-grape-soft text-[#4d2bb3]",
  closed: "bg-paper text-muted ring-1 ring-line",
};

export default function ToneChip({ tone, children, big }: { tone: Tone; children: React.ReactNode; big?: boolean }) {
  return <span className={`inline-block whitespace-nowrap rounded-full font-semibold ${big ? "px-4 py-1.5 text-base" : "px-2.5 py-0.5 text-[13px]"} ${TONES[tone]}`}>{children}</span>;
}
