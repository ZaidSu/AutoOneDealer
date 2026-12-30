import type { Metadata } from "next";
import { notFound } from "next/navigation";
import TitleDetailView from "@/components/loans/TitleDetailView";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import { dbState, fresh } from "@/lib/db";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { staffNames } from "@/lib/bhph/store";
import { getTitle } from "@/lib/bhph/titles-store";

export const metadata: Metadata = { title: "Title" };
export const dynamic = "force-dynamic";

export default async function TitlePage({ params }: { params: Promise<{ id: string }> }) {
  await requireLoansStaff();
  const { id } = await params;
  const state = await dbState();
  if (state !== "ready") return <><PageHeader title="Title" /><DbNotice state={state} what="Titles" /></>;
  const [found, staff] = await fresh("Title", () => Promise.all([getTitle(id), staffNames()]));
  if (!found) notFound();
  return <TitleDetailView title={found.title} events={found.events} staff={staff} today={todayInTexas()} />;
}
