import { autopayConfigured, getAutopay } from "@/lib/bhph/autopay-store";
import { consentText } from "@/lib/bhph/autopay-core";
import { cardFeeCents } from "@/lib/bhph/fee-core";
import { getFeeOn } from "@/lib/bhph/fee-store";
import { requirePortal } from "@/lib/bhph/portal-session";
import PortalFrame from "../PortalFrame";
import Switcher from "../Switcher";
import AutopayClient from "./AutopayClient";

export const metadata = { title: "Autopay" };
export const dynamic = "force-dynamic";

export default async function PortalAutopay({ searchParams }: { searchParams: Promise<{ a?: string; first?: string }> }) {
  const { base, accounts } = await requirePortal();
  const { a, first } = await searchParams;
  const acct = accounts.find((x) => x.id === a) ?? accounts[0];
  if (!acct) return <PortalFrame active=""><p className="mt-6 text-[var(--f-muted)]">No accounts found.</p></PortalFrame>;
  const on = autopayConfigured();
  const cur = on ? await getAutopay(acct.id).catch(() => null) : null;
  const fee = cardFeeCents(acct.paymentCents, await getFeeOn());
  const open = acct.state === "active" || acct.state === "on_hold";
  return (
    <PortalFrame active="">
      {first === "1" && on && !cur && <p className="mb-3 rounded-xl bg-[var(--f-blue-soft)] px-4 py-3 text-sm font-medium text-[#1d4ed8]">Welcome! Last step: add the card you want us to charge for your payments.</p>}
      <h1 className="mb-4 text-[1.6rem] font-semibold tracking-tight">Autopay</h1>
      <Switcher accounts={accounts} current={acct.id} href={`${base}/autopay`} />
      {!on || !open ? (
        <p className="f-card p-5 text-[var(--f-muted)]">{open ? "Autopay is not available yet. Ask the dealership." : "This account does not use autopay."}</p>
      ) : (
        <>
          <p className="mb-4 text-[14px] text-[#475467]">Never miss a payment. Save a card and we take each payment (<b>{(acct.paymentCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })}</b>) on its due date.{fee > 0 && <> Card payments have a processing fee of about <b>{(fee / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })}</b> each time. You can pay with no fee by Zelle, Cash App, cash or check instead.</>}</p>
          <AutopayClient loanId={acct.id} cfg={{ appId: process.env.SQUARE_APPLICATION_ID ?? "", locationId: process.env.SQUARE_LOCATION_ID ?? "", sandbox: process.env.SQUARE_ENV === "sandbox" }} current={cur ? { main: cur.mainLabel, backup: cur.backupLabel } : null} consent={consentText({ paymentCents: acct.paymentCents, feeCents: fee, label: "my card" })} />
        </>
      )}
      {first === "1" && on && !cur && <p className="mt-5 text-center"><a className="text-sm font-medium text-[var(--f-muted)] underline" href={`${base}/?skip=1&a=${acct.id}`}>Skip for now</a></p>}
    </PortalFrame>
  );
}
