import type { Tone } from "@/lib/bhph/loan-math";
export default function Badge({ tone, children }: { tone: Tone | "neutral"; children: React.ReactNode }) {
  return <span className={`f-badge ${tone}`}>{children}</span>;
}
