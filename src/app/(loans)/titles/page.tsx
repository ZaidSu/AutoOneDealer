import type { Metadata } from "next";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import TitlesView from "@/components/loans/TitlesView";
import { dbState, fresh } from "@/lib/db";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { OUT_TOO_LONG_DAYS } from "@/lib/bhph/titles-core";
import { listTitles, summarizeTitles } from "@/lib/bhph/titles-store";
import Stat from "@/components/loans/Stat";

export const metadata: Metadata = { title: "Titles" };
export const dynamic = "force-dynamic";

export default async function TitlesPage() {
  await requireLoansStaff();
  const header = <PageHeader title="Titles" description="Where every paper title is: which folder, who has it, and when it was released." />;
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Titles" /></>;
  const titles = await fresh("Titles", () => listTitles());
  const sum = summarizeTitles(titles);
  return (
    <div className="max-w-5xl">
      {header}
      {sum.outTooLong.length > 0 && (
        <div role="status" className="mb-4 rounded-xl bg-sun-soft px-4 py-3 text-[15px] ring-1 ring-sun/40">
          <span className="font-semibold">Still out for more than {OUT_TOO_LONG_DAYS} days:</span> {sum.outTooLong.map((t) => `${t.vinEnding} with ${t.checkedOutTo}`).join(", ")}
        </div>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Titles filed" value={String(sum.filed)} tone="blue" />
        <Stat label="Checked out" value={String(sum.out.length)} tone={sum.out.length ? "amber" : "green"} />
        <Stat label="Out too long" value={String(sum.outTooLong.length)} tone={sum.outTooLong.length ? "red" : "green"} note={`over ${OUT_TOO_LONG_DAYS} days`} />
        <Stat label="In-house finance" value={String(titles.filter((t) => t.folder === 8 && !t.releasedOn).length)} tone="purple" note="folder 8" />
      </div>
      <TitlesView outTooLongDays={OUT_TOO_LONG_DAYS} rows={titles.map((t) => ({ id: t.id, vinEnding: t.vinEnding, year: t.year, make: t.make, model: t.model, state: t.state, stockNumber: t.stockNumber, folder: t.folder, note: t.note, checkedOutTo: t.checkedOutTo, outDays: t.outDays, releasedOn: t.releasedOn, loanCustomer: t.loanCustomer }))} />
    </div>
  );
}
