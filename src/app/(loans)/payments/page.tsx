import type { Metadata } from "next";
import PaymentsView from "@/components/fin/PaymentsView";
import DbNotice from "@/components/ui/DbNotice";
import { dbState, fresh } from "@/lib/db";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { dollars, isDay } from "@/lib/bhph/money";
import { monthRange } from "@/lib/bhph/reports-core";
import ClaimsBox from "@/components/fin/ClaimsBox";
import { pendingClaims } from "@/lib/bhph/claims-store";
import FeeToggle from "@/components/fin/FeeToggle";
import { getFeeOn } from "@/lib/bhph/fee-store";
import { paymentsNeedingReview } from "@/lib/bhph/square-store";
import { listLoans, paymentsBetween, staffNames } from "@/lib/bhph/store";

export const metadata: Metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const me = await requireLoansStaff();
  const sp = await searchParams;
  const today = todayInTexas();
  const month = monthRange(today);
  let from = sp.from && isDay(sp.from) ? sp.from : month.from;
  let to = sp.to && isDay(sp.to) ? sp.to : month.to;
  if (from > to) [from, to] = [to, from];
  const state = await dbState();
  if (state !== "ready") return <DbNotice state={state} what="Payments" />;

  const [rows, loans, staff, monthRows, review, claims] = await fresh("Payments", () => Promise.all([paymentsBetween(from, to), listLoans(), staffNames(), paymentsBetween(month.from, month.to), paymentsNeedingReview(), pendingClaims()]));
  const live = (r: { voided: boolean }) => !r.voided;
  const sum = (a: { amountCents: number }[]) => a.reduce((t, r) => t + r.amountCents, 0);
  const voided = rows.filter((r) => r.voided);
  const feeOn = await getFeeOn();
  return (
    <>
    <ClaimsBox claims={claims.map((c) => ({ id: c.id, customerName: c.customerName, accountNo: c.accountNo, amountCents: c.amountCents, method: c.method, createdAt: c.createdAt }))} />
    {review.length > 0 && (
      <div role="alert" className="mx-auto mt-4 max-w-[1200px] px-4 sm:px-6"><div className="rounded-xl border border-[#f5c2c7] bg-[#fdf2f2] p-4 text-sm"><p className="font-semibold text-[#8a1c24]">{review.length === 1 ? "1 online payment needs a look" : `${review.length} online payments need a look`}</p><ul className="mt-1 space-y-1">{review.map((r) => <li key={r.id}>{r.customerName} ({r.accountNo}), {dollars(r.amountCents)}: money was taken in Square but could not be added. {r.note} Square payment {r.squarePaymentId}</li>)}</ul></div></div>
    )}
    {(me.role === "owner" || me.role === "developer") && <FeeToggle initial={feeOn} />}
    <PaymentsView
      rows={rows} today={today} from={from} to={to} staff={staff.length ? staff : ["Other"]}
      accounts={loans.filter((l) => l.state === "active" || l.state === "on_hold").map((l) => ({ id: l.id, name: l.customerName, accountNo: l.accountNo, vehicle: l.vehicle, leftCents: l.money.leftCents, nextCents: l.money.next?.cents ?? null, lateCents: l.money.lateCents }))}
      todayCents={sum(monthRows.filter((r) => live(r) && r.paidOn === today))} monthCents={sum(monthRows.filter(live))}
      voidedCount={voided.length} voidedCents={sum(voided)}
    />
    </>
  );
}