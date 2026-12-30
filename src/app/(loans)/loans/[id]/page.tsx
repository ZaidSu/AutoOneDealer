import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LoanDetailView from "@/components/loans/LoanDetailView";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import { dbState, fresh } from "@/lib/db";
import { scheduleRows, todayInTexas } from "@/lib/bhph/loan-math";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { getAutopay } from "@/lib/bhph/autopay-store";
import { getLoanDetail, staffNames, termsOf } from "@/lib/bhph/store";

export const metadata: Metadata = { title: "Loan" };
export const dynamic = "force-dynamic";

export default async function LoanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pay?: string; portal?: string }> }) {
  await requireLoansStaff();
  const { id } = await params;
  const { pay, portal } = await searchParams;
  const state = await dbState();
  if (state !== "ready") return <><PageHeader title="Loan" /><DbNotice state={state} what="Buy Here Pay Here" /></>;
  const [detail, staff] = await fresh("Loan", () => Promise.all([getLoanDetail(id), staffNames()]));
  if (!detail) notFound();
  const autopay = await getAutopay(id).catch(() => null);
  const today = todayInTexas();
  const schedule = scheduleRows(termsOf(detail.loan), detail.loan.paidCents, today);
  return (
    <LoanDetailView autopay={autopay} detail={detail} schedule={schedule} staff={staff.length ? staff : ["Other"]} today={today} openPay={pay === "1"} portalNote={portal === "sent" || portal === "failed" ? portal : undefined} />
  );
}
