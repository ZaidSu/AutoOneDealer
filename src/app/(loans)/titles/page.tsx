import type { Metadata } from "next";
import DbNotice from "@/components/ui/DbNotice";
import Link from "next/link";
import Icon from "@/components/fin/Icon";
import Metric from "@/components/fin/Metric";
import TitlesView from "@/components/loans/TitlesView";
import { dbState, fresh } from "@/lib/db";
import { requireLoansStaff } from "@/lib/bhph/guard";
import { OUT_TOO_LONG_DAYS } from "@/lib/bhph/titles-core";
import { listTitles, summarizeTitles } from "@/lib/bhph/titles-store";

export const metadata: Metadata = { title: "Titles" };
export const dynamic = "force-dynamic";

export default async function TitlesPage() {
  await requireLoansStaff();
  const header = <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="page-title">Vehicle Titles</h1><p className="mt-1 text-[var(--f-muted)]">Where every paper title is: which folder, who has it, and when it was released.</p></div><Link href="/titles/new" className="btn btn-primary"><Icon name="plus" className="size-4" />Add title</Link></div>;
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Titles" /></>;
  const titles = await fresh("Titles", () => listTitles());
  const sum = summarizeTitles(titles);
  return (
    <div>
      {header}
      {sum.outTooLong.length > 0 && (
        <div role="status" className="mb-4 rounded-xl border border-[#fedf89] bg-[var(--f-amber-soft)] px-4 py-3 text-sm text-[#7a2e0e]">
          <span className="font-semibold">Still out for more than {OUT_TOO_LONG_DAYS} days:</span> {sum.outTooLong.map((t) => `${t.vinEnding} with ${t.checkedOutTo}`).join(", ")}
        </div>
      )}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Titles filed" value={String(sum.filed)} icon="title" />
        <Metric label="Checked out" value={String(sum.out.length)} icon="clock" tone={sum.out.length ? "soon" : "good"} />
        <Metric label="Out too long" value={String(sum.outTooLong.length)} icon="alert" tone={sum.outTooLong.length ? "late" : "good"} note={`over ${OUT_TOO_LONG_DAYS} days`} />
        <Metric label="Financed in-house" value={String(titles.filter((t) => t.folder === 8 && !t.releasedOn).length)} icon="payments" note="folder 8" />
      </div>
      <TitlesView outTooLongDays={OUT_TOO_LONG_DAYS} rows={titles.map((t) => ({ id: t.id, vinEnding: t.vinEnding, year: t.year, make: t.make, model: t.model, state: t.state, stockNumber: t.stockNumber, folder: t.folder, note: t.note, checkedOutTo: t.checkedOutTo, outDays: t.outDays, releasedOn: t.releasedOn, loanCustomer: t.loanCustomer }))} />
    </div>
  );
}
