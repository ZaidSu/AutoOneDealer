import Link from "next/link";
import { notFound } from "next/navigation";
import PrintButton from "@/components/loans/PrintButton";
import { dayText, dollars } from "@/lib/bhph/money";
import { requirePortal } from "@/lib/bhph/portal-session";
import { receiptFor } from "@/lib/bhph/store";
import PortalFrame from "../../PortalFrame";

export const metadata = { title: "Receipt" };
export const dynamic = "force-dynamic";
const METHOD: Record<string, string> = { cash: "Cash", check: "Check", card: "Card", transfer: "Bank transfer", other: "Other", square: "Online", zelle: "Zelle", cashapp: "Cash App" };

export default async function PortalReceipt({ params }: { params: Promise<{ id: string }> }) {
  const { base, accounts } = await requirePortal();
  const { id } = await params;
  // Only payments on this customer's own accounts, and never a voided one.
  const acct = accounts.find((a) => a.payments.some((p) => p.id === id));
  if (!acct) notFound();
  const rc = await receiptFor(acct.id, id);
  if (!rc || rc.payment.voidedAt) notFound();
  const p = rc.payment;
  return (
    <PortalFrame active="/history">
      <style>{`@media print { nav, header, .no-print { display: none !important; } }`}</style>
      <p className="no-print mb-3 text-sm"><Link href={`${base}/history`} className="font-semibold text-[var(--f-brand)]">← Payment history</Link></p>
      <article className="f-card p-6" aria-label={`Receipt ${p.receiptNo}`}>
        <p className="text-center text-[13px] font-medium uppercase tracking-wide text-[var(--f-muted)]">Payment receipt #{p.receiptNo}</p>
        <p className="num mt-2 text-center text-4xl font-semibold">{dollars(p.amountCents)}</p>
        <dl className="mt-6 space-y-3 text-[15px]">
          {([["Customer", acct.customerName], ["Vehicle", acct.vehicle], ["Account", acct.accountNo], ["Date paid", dayText(p.paidOn)], ["Paid by", METHOD[p.method] ?? p.method], ["Balance after", dollars(rc.leftAfterCents)]] as [string, string][]).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-[var(--f-line)] pb-3 last:border-0"><dt className="text-[var(--f-muted)]">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
          ))}
        </dl>
      </article>
      <div className="no-print mt-4"><PrintButton /></div>
    </PortalFrame>
  );
}
