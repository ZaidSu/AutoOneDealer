import type { Metadata } from "next";
import AddTitleForm from "@/components/loans/AddTitleForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireLoansStaff } from "@/lib/bhph/guard";

export const metadata: Metadata = { title: "Add title" };

export default async function NewTitlePage() {
  await requireLoansStaff();
  return <><PageHeader title="Add a title" description="File a paper title that isn't in the list yet." /><AddTitleForm /></>;
}
