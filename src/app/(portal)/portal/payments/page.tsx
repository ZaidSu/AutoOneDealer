import Icon from "@/components/fin/Icon";
import { dayText, dollars } from "@/lib/bhph/money";
import { requirePortal } from "@/lib/bhph/portal-session";
import PortalFrame from "../PortalFrame";
import Switcher from "../Switcher";

export const metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

// Set these in Vercel: PAY_ZELLE (the email or phone Zelle payments go to) and PAY_CASHAPP (the $cashtag).
const clean = (v: string | undefined) => (v ?? "").trim().slice(0, 80);

export default async function PortalPayments({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  const { base, accounts } = await requirePortal();
  const { a } = await searchParams;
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
      {amounts.length > 0 && (
        <section className="f-card divide-y divide-[var(--f-line)]" aria-label="Amounts">
          {amounts.map(([label, cents, note]) => <div key={label} className="flex items-center justify-between px-5 py-4"><span><span className="block font-medium">{label}</span><span className="block text-[13px] text-[var(--f-muted)]">{note}</span></span><span className="num text-lg font-semibold">{dollars(cents)}</span></div>)}
        </section>
      )}
      <h2 className="section-title mb-2 mt-6">Ways to pay</h2>
      {methods.length === 0 ? <p className="f-card p-5 text-[var(--f-muted)]">Ask the dealership how to pay. Online payment options are coming.</p> : (
        <div className="space-y-3">{methods.map((m) => (
          <div key={m.name} className="f-card flex items-center gap-4 p-5"><span className="grid size-11 place-items-center rounded-xl bg-[#f2f4f7] text-[#344054]"><Icon name="payments" className="size-5" /></span><div><p className="font-semibold">{m.name}</p><p className="text-sm text-[var(--f-muted)]">{m.how}</p></div></div>
        ))}</div>
      )}
      <div className="mt-5 rounded-xl bg-[var(--f-blue-soft)] p-4 text-sm text-[#1d4ed8]">
        <p className="font-semibold">Put {acct.accountNo} in the note.</p>
        <p className="mt-1 text-[#344054]">That is how we match your payment. It shows here once the dealership records it.</p>
      </div>
    </PortalFrame>
  );
}
