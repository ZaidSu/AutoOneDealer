import Icon from "@/components/fin/Icon";
import { getFeeOn } from "@/lib/bhph/fee-store";
import { squareConfigured } from "@/lib/bhph/square-store";
import { dayText, dollars } from "@/lib/bhph/money";
import { requirePortal } from "@/lib/bhph/portal-session";
import PortalFrame from "../PortalFrame";
import Switcher from "../Switcher";
import CopyButton from "./CopyButton";
import PayOnline from "./PayOnline";

export const metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

// Set these in Vercel: PAY_ZELLE (the email or phone Zelle payments go to) and PAY_CASHAPP (the $cashtag).
const clean = (v: string | undefined) => (v ?? "").trim().slice(0, 80);

export default async function PortalPayments({ searchParams }: { searchParams: Promise<{ a?: string; paid?: string }> }) {
  const { base, accounts } = await requirePortal();
  const { a, paid } = await searchParams;
  const acct = accounts.find((x) => x.id === a) ?? accounts[0];
  const zelle = clean(process.env.PAY_ZELLE);
  const cash = clean(process.env.PAY_CASHAPP);
  if (!acct) return <PortalFrame active="/payments"><p className="mt-6 text-[var(--f-muted)]">No accounts found.</p></PortalFrame>;
  const amounts = [
    acct.nextDue && acct.nextCents ? ["Next payment", acct.nextCents, `Due ${dayText(acct.nextDue)}`] : null,
    acct.lateCents > 0 ? ["Past due", acct.lateCents, `${acct.daysLate} days late`] : null,
    acct.leftCents > 0 ? ["Pay in full", acct.leftCents, "Pays off your account"] : null,
  ].filter(Boolean) as [string, number, string][];
  const methods = [zelle && { name: "Zelle", how: `Send to ${zelle}` }, cash && { name: "Cash App", how: `Send to ${cash}` }].filter(Boolean) as { name: string; how: string }[];

  return (
    <PortalFrame active="/payments">
      <h1 className="mb-4 text-[1.6rem] font-semibold tracking-tight">Make a payment</h1>
      <Switcher accounts={accounts} current={acct.id} href={`${base}/payments`} />
      {paid === "1" && <p role="status" className="mb-4 rounded-xl bg-[var(--f-green-soft)] px-4 py-3 text-sm font-medium text-[var(--f-green)]">Thank you. Your payment is on its way. It shows up under Payment history within a few minutes (a bank payment can take a few days).</p>}
      {amounts.length > 0 && (
        <section className="f-card divide-y divide-[var(--f-line)]" aria-label="Amounts">
          {amounts.map(([label, cents, note]) => <div key={label} className="flex items-center justify-between px-5 py-4"><span><span className="block font-medium">{label}</span><span className="block text-[13px] text-[var(--f-muted)]">{note}</span></span><span className="num text-lg font-semibold">{dollars(cents)}</span></div>)}
        </section>
      )}
      {squareConfigured() && acct.leftCents > 0 && (
        <div className="mt-6"><PayOnline feeOn={await getFeeOn()} loanId={acct.id} leftCents={acct.leftCents} options={amounts.filter(([, c]) => c >= 100).map(([label, cents]) => ({ label, cents: Math.min(cents, acct.leftCents) }))} /></div>
      )}
      <h2 className="section-title mb-2 mt-6">{squareConfigured() ? "Other ways to pay" : "Ways to pay"}</h2>
      {methods.length === 0 ? <p className="f-card p-5 text-[var(--f-muted)]">Ask the dealership how to pay.</p> : (
        <div className="space-y-3">
          {zelle && (
            <div className="f-card p-5">
              <div className="flex items-center gap-4"><span className="grid size-11 place-items-center rounded-xl bg-[#f2f4f7] text-[#344054]"><Icon name="payments" className="size-5" /></span><div className="min-w-0 flex-1"><p className="font-semibold">Zelle</p><p className="break-all text-sm text-[var(--f-muted)]">Send to {zelle}</p></div><CopyButton text={zelle} label="Copy email" /></div>
              <p className="mt-3 text-[13px] text-[var(--f-muted)]">Tap Copy email, then open your bank app, choose Zelle, paste it, and put {acct.accountNo} in the note.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[["Chase", "https://www.chase.com"], ["Wells Fargo", "https://www.wellsfargo.com"], ["Bank of America", "https://www.bankofamerica.com"], ["Capital One", "https://www.capitalone.com"]].map(([n, u]) => <a key={n} href={u} target="_blank" rel="noopener noreferrer" className="btn btn-sm">Open {n}</a>)}
              </div>
            </div>
          )}
          {cash && (
            <div className="f-card flex items-center gap-4 p-5"><span className="grid size-11 place-items-center rounded-xl bg-[#f2f4f7] text-[#344054]"><Icon name="payments" className="size-5" /></span><div className="min-w-0 flex-1"><p className="font-semibold">Cash App</p><p className="break-all text-sm text-[var(--f-muted)]">Send to {cash}</p></div><a className="btn btn-sm btn-primary shrink-0" href={`https://cash.app/${cash.startsWith("$") ? cash : "$" + cash}`} target="_blank" rel="noopener noreferrer">Open Cash App</a></div>
          )}
        </div>
      )}
      <div className="mt-5 rounded-xl bg-[var(--f-blue-soft)] p-4 text-sm text-[#1d4ed8]">
        <p className="font-semibold">Put {acct.accountNo} in the note.</p>
        <p className="mt-1 text-[#344054]">That is how we match your payment. It shows here once the dealership records it.</p>
      </div>
    </PortalFrame>
  );
}
