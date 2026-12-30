import type { Metadata } from "next";
import PaymentsView from "@/components/fin/PaymentsView";
import DbNotice from "@/components/ui/DbNotice";
import { dbState, fresh } from "@/lib/db";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { isDay } from "@/lib/bhph/money";
import { monthRange } from "@/lib/bhph/reports-core";
import { listLoans, paymentsBetween, staffNames } from "@/lib/bhph/store";

export const metadata: Metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireLoansStaff();
  const sp = await searchParams;
  const today = todayInTexas();
  const month = monthRange(today);
  let from = sp.from && isDay(sp.from) ? sp.from : month.from;
  let to = sp.to && isDay(sp.to) ? sp.to : month.to;
  if (from > to) [from, to] = [to, from];
  const state = await dbState();
  if (state !== "ready") return <DbNotice state={state} what="Payments" />;

  const [rows, loans, staff, monthRows] = await fresh("Payments", () => Promise.all([paymentsBetween(from, to), listLoans(), staffNames(), paymentsBetween(month.from, month.to)]));
  const live = (r: { voided: boolean }) => !r.voided;
  const sum = (a: { amountCents: number }[]) => a.reduce((t, r) => t + r.amountCents, 0);
  const voided = rows.filter((r) => r.voided);
  return (
    <PaymentsView
      rows={rows} today={today} from={from} to={to} staff={staff.length ? staff : ["Other"]}
      accounts={loans.filter((l) => l.state === "active" || l.state === "on_hold").map((l) => ({ id: l.id, name: l.customerName, accountNo: l.accountNo, vehicle: l.vehicle, leftCents: l.money.leftCents, nextCents: l.money.next?.cents ?? null, lateCents: l.money.lateCents }))}
      todayCents={sum(monthRows.filter((r) => live(r) && r.paidOn === today))} monthCents={sum(monthRows.filter(live))}
      voidedCount={voided.length} voidedCents={sum(voided)}
    />
  );
}
