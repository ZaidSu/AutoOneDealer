import type { Metadata } from "next";
import AddLoanForm from "@/components/loans/AddLoanForm";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import { dbState } from "@/lib/db";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { requireLoansStaff } from "@/lib/bhph/guard";

export const metadata: Metadata = { title: "Add loan" };
export const dynamic = "force-dynamic";

export default async function NewLoanPage() {
  await requireLoansStaff();
  const header = <PageHeader title="Add loan" description="Type in what is owed today and the payment plan from the contract." />;
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Buy Here Pay Here" /></>;
  return <div>{header}<AddLoanForm today={todayInTexas()} /></div>;
}
