import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PrintButton from "@/components/loans/PrintButton";
import { getDealershipInfo } from "@/lib/ai/settings";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { dayText, dollars } from "@/lib/bhph/money";
import { receiptFor } from "@/lib/bhph/store";
import { dealership } from "@/lib/dealership";

export const metadata: Metadata = { title: "Receipt" };
export const dynamic = "force-dynamic";

const METHOD: Record<string, string> = { cash: "Cash", check: "Check", card: "Card", transfer: "Transfer", other: "Other", square: "Online", zelle: "Zelle", cashapp: "Cash App" };

export default async function ReceiptPage({ params }: { params: Promise<{ id: string; paymentId: string }> }) {
  await requireLoansStaff();
  const { id, paymentId } = await params;
  const rc = await receiptFor(id, paymentId);
  if (!rc) notFound();
  const { detail, payment: p, leftAfterCents } = rc;
  const { loan } = detail;
  const info = await getDealershipInfo().catch(() => null);
  const voided = Boolean(p.voidedAt);

  return (
    <div className="max-w-xl">
      {/* Printing hides the menus and the buttons, so only the receipt comes out. */}
      <style>{`@media print { .topbar, .sidebar, .no-print { display: none !important; } main { padding: 0 !important; } }`}</style>
      <p className="no-print mb-3 text-sm"><Link href={`/loans/${id}`} className="font-semibold text-azure hover:underline">← Back to {loan.customerName}</Link></p>
      <article className="panel relative p-6" aria-label={`Receipt ${p.receiptNo}`}>
        {voided && <p className="mb-3 text-center text-4xl font-bold tracking-widest text-signal-dark">VOID</p>}
        <header className="border-b border-line pb-4 text-center">
          <h1 className="text-2xl font-semibold">{dealership.name} LLC</h1>
          {info?.address && <p className="text-muted">{info.address}</p>}
          <p className="mt-2 text-lg font-semibold">Payment receipt #{p.receiptNo}</p>
        </header>
        <dl className="mt-4 space-y-2 text-[16px]">
          {[
            ["Date paid", dayText(p.paidOn)],
            ["Customer", loan.customerName],
            ["Car", `${loan.vehicle}${loan.vinEnding ? ` (VIN ends ${loan.vinEnding})` : ""}`],
            ["How paid", `${METHOD[p.method] ?? p.method}${p.reference ? `, ${p.reference}` : ""}`],
            ["Taken by", p.takenBy],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
          ))}
        </dl>
        <div className="mt-5 rounded-xl bg-paper p-4 text-center ring-1 ring-line">
          <p className="text-sm text-muted">Amount paid</p>
          <p className={`text-4xl font-bold tabular-nums ${voided ? "line-through" : ""}`}>{dollars(p.amountCents)}</p>
        </div>
        {!voided && (
          <p className="mt-4 text-center text-[15px]">Balance after this payment: <span className="font-semibold">{dollars(leftAfterCents)}</span><br /><span className="text-sm text-muted">Balance as tracked in Auto One Finance.</span></p>
        )}
        {voided && <p className="mt-4 text-center text-[15px] text-signal-dark">This receipt was voided: {p.voidReason}</p>}
      </article>
      <div className="no-print mt-4"><PrintButton /></div>
    </div>
  );
}
