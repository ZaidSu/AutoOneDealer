import Link from "next/link";
import Badge from "@/components/fin/Badge";
import { requireCardOnFile } from "@/lib/bhph/autopay-store";
import { dayText, dollars } from "@/lib/bhph/money";
import { requirePortal } from "@/lib/bhph/portal-session";
import PortalFrame from "../PortalFrame";
import Switcher from "../Switcher";

export const metadata = { title: "History" };
export const dynamic = "force-dynamic";
const METHOD: Record<string, string> = { cash: "Cash", check: "Check", card: "Card", transfer: "Bank transfer", other: "Other", square: "Online", zelle: "Zelle", cashapp: "Cash App" };

export default async function PortalHistory({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  const { base, accounts } = await requirePortal();
  const { a } = await searchParams;
  const acct = accounts.find((x) => x.id === a) ?? accounts[0];
  if (acct) await requireCardOnFile(base, acct);
  return (
    <PortalFrame active="/history">
      <h1 className="mb-4 text-[1.6rem] font-semibold tracking-tight">Payment history</h1>
      {acct && <Switcher accounts={accounts} current={acct.id} href={`${base}/history`} />}
      <div className="f-card">
        {!acct || acct.payments.length === 0 ? <p className="px-5 py-10 text-center text-[var(--f-muted)]">No payments yet.</p> : (
          <ul className="divide-y divide-[var(--f-line)]">{acct.payments.map((p) => (
            <li key={p.id}><Link href={`${base}/receipt/${p.id}`} className="flex items-center justify-between gap-3 px-5 py-4">
              <span><span className="num block text-[17px] font-semibold">{dollars(p.amountCents)}</span><span className="block text-[13px] text-[var(--f-muted)]">{dayText(p.paidOn)} · {METHOD[p.method] ?? p.method} · Receipt {p.receiptNo}</span></span>
              <Badge tone="good">Received</Badge></Link></li>
          ))}</ul>
        )}
      </div>
    </PortalFrame>
  );
}
