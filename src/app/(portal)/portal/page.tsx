import Link from "next/link";
import { redirect } from "next/navigation";
import Icon from "@/components/fin/Icon";
import Badge from "@/components/fin/Badge";
import { Progress } from "@/components/fin/charts";
import { dayShort, dayText, dollars } from "@/lib/bhph/money";
import { autopayConfigured, getAutopay } from "@/lib/bhph/autopay-store";
import { requirePortal } from "@/lib/bhph/portal-session";
import PortalFrame from "./PortalFrame";
import Switcher from "./Switcher";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function PortalHome({ searchParams }: { searchParams: Promise<{ a?: string; skip?: string }> }) {
  const { base, accounts } = await requirePortal();
  const { a, skip } = await searchParams;
  const acct = accounts.find((x) => x.id === a) ?? accounts[0];
  if (!acct) return <PortalFrame active=""><div className="f-card mt-6 p-6 text-center"><h1 className="text-lg font-semibold">No accounts found</h1><p className="mt-1 text-[var(--f-muted)]">Please contact the dealership.</p></div></PortalFrame>;
  const pct = acct.financedCents > 0 ? (acct.paidCents / acct.financedCents) * 100 : 0;
  const open = acct.state === "active";
  const behind = acct.lateCents > 0;
  const needAutopay = open && autopayConfigured() && !(await getAutopay(acct.id).catch(() => null));
  // Autopay comes first: right after creating a password (or signing in), a customer without it lands on the card page.
  if (needAutopay && skip !== "1") redirect(`${base}/autopay?a=${acct.id}&first=1`);
  return (
    <PortalFrame active="">
      <p className="text-[var(--f-muted)]">Hello,</p>
      <h1 className="mb-4 text-[1.6rem] font-semibold leading-tight tracking-tight">{acct.customerName.split(" ")[0]}</h1>
      <Switcher accounts={accounts} current={acct.id} href={base || "/"} />

      {needAutopay && <Link href={`${base}/autopay?a=${acct.id}`} className="mb-4 flex items-center justify-between rounded-xl border border-[var(--f-line)] bg-[var(--f-blue-soft)] px-4 py-3 text-sm font-semibold text-[#1d4ed8]">Set up autopay so you never miss a payment<Icon name="chevron" className="size-4" /></Link>}
      <section className="f-card p-5" aria-label="Balance">
        <p className="text-[13px] font-medium text-[var(--f-muted)]">Remaining balance</p>
        <p className="num mt-1 text-[2.4rem] font-semibold leading-none tracking-tight">{dollars(acct.leftCents)}</p>
        <div className="mt-5"><Progress pct={pct} label="Paid so far" /></div>
        <div className="mt-2 flex justify-between text-[13px] text-[var(--f-muted)]"><span>{dollars(acct.paidCents)} paid</span><span>{Math.round(pct)}%</span></div>
        {open && behind && <p className="mt-4 rounded-lg bg-[var(--f-red-soft)] px-3 py-2 text-sm font-medium text-[var(--f-red-text)]">{dollars(acct.lateCents)} is past due ({acct.daysLate} days).</p>}
        {open && (
          <Link href={`${base}/payments${accounts.length > 1 ? `?a=${acct.id}` : ""}`} className="btn btn-primary mt-5 !h-12 w-full !text-[15px]"><Icon name="payments" className="size-5" />Make a payment</Link>
        )}
        {!open && <p className="mt-4"><Badge tone="paid">{acct.state === "paid_off" ? "Paid in full" : "Closed"}</Badge></p>}
      </section>

      {open && acct.nextDue && (
        <section className="f-card mt-4 flex items-center justify-between gap-4 p-5" aria-label="Next payment">
          <div><p className="text-[13px] font-medium text-[var(--f-muted)]">Next payment</p><p className="num text-xl font-semibold">{dollars(acct.nextCents ?? acct.paymentCents)}</p></div>
          <div className="text-right"><p className="text-[13px] text-[var(--f-muted)]">Due</p><p className="font-semibold">{dayText(acct.nextDue)}</p></div>
        </section>
      )}

      <section className="f-card mt-4 flex items-center gap-4 p-5" aria-label="Vehicle">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[#f2f4f7] text-[#344054]"><Icon name="car" className="size-6" /></span>
        <div className="min-w-0"><p className="truncate font-semibold">{acct.vehicle}</p><p className="text-[13px] text-[var(--f-muted)]">{acct.accountNo}{acct.vinEnding ? ` · VIN ending ${acct.vinEnding}` : ""}</p></div>
      </section>

      <section className="f-card mt-4" aria-label="Recent payments">
        <div className="flex items-center justify-between px-5 pt-5"><h2 className="section-title">Recent payments</h2><Link className="text-[13px] font-semibold text-[var(--f-brand)]" href={`${base}/history`}>View all</Link></div>
        {acct.payments.length === 0 ? <p className="px-5 py-6 text-sm text-[var(--f-muted)]">No payments yet.</p> : (
          <ul className="mt-2 divide-y divide-[var(--f-line)]">{acct.payments.slice(0, 3).map((p) => (
            <li key={p.id}><Link href={`${base}/receipt/${p.id}`} className="flex items-center justify-between px-5 py-3.5"><span><span className="block font-medium">{dollars(p.amountCents)}</span><span className="block text-[13px] text-[var(--f-muted)]">{dayShort(p.paidOn)}</span></span><Badge tone="good">Received</Badge></Link></li>
          ))}</ul>
        )}
      </section>
    </PortalFrame>
  );
}
