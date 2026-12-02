// Deals: every deal the team is working, where it stands (Working, Pending, Done deal, Dead deal) and whether the lender has
// funded it. Westlake's funding emails fill in Funded / On hold by themselves.
import type { Metadata } from "next";
import DealsView from "@/components/deals/DealsView";
import DbNotice from "@/components/ui/DbNotice";
import { requirePageStaff } from "@/lib/auth/guard";
import { dbState, fresh } from "@/lib/db";
import { listReps } from "@/lib/db/data";
import { listDeals } from "@/lib/deals/store";

export const metadata: Metadata = { title: "Deals" };
export const dynamic = "force-dynamic";

export default async function DealsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePageStaff();
  const params = await searchParams;
  const state = await dbState();
  const title = (
    <header className="mb-4 flex flex-wrap items-center gap-3">
      <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-[#7048e8] text-white">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h4v12H4zM10 6h4v8h-4zM16 6h4v5h-4z" /></svg>
      </span>
      <div>
        <h1 className="page-title leading-tight">Deals</h1>
        <p className="text-sm text-muted">Where every deal stands, and whether the lender has funded it. Drag a deal to another column when it moves along.</p>
      </div>
    </header>
  );
  if (state !== "ready") return <>{title}<DbNotice state={state} what="Deals" /></>;
  const [items, reps] = await fresh("Deals", () => Promise.all([listDeals(), listReps()]));
  const view = params.view === "list" || params.view === "dashboard" ? params.view : "board";
  return (
    <>
      {title}
      <DealsView initial={items} reps={reps.map((r) => ({ id: r.id, name: r.name }))} startView={view} startNew={params.new === "1"} />
    </>
  );
}
