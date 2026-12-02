// Inventory -> Allocations: the board of car requests (what to get, move, or sort out), like the manager's Asana project.
import type { Metadata } from "next";
import AllocationsView from "@/components/allocations/AllocationsView";
import DbNotice from "@/components/ui/DbNotice";
import { listAllocations } from "@/lib/allocations/store";
import { requirePageStaff } from "@/lib/auth/guard";
import { dbState, fresh } from "@/lib/db";
import { listReps } from "@/lib/db/data";
import { dealership } from "@/lib/dealership";
import { dayKey } from "@/lib/utils/time";

export const metadata: Metadata = { title: "Allocations" };
export const dynamic = "force-dynamic";

export default async function AllocationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePageStaff();
  const params = await searchParams;
  const state = await dbState();
  const title = (
    <header className="mb-4 flex flex-wrap items-center gap-3">
      <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-[#4ecbc4] text-white">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
      </span>
      <div>
        <h1 className="page-title leading-tight">Inventory and allocations</h1>
        <p className="text-sm text-muted">Cars to get, move or sort out. Drag a card to another column when it moves along.</p>
      </div>
    </header>
  );
  if (state !== "ready") return <>{title}<DbNotice state={state} what="Allocations" /></>;
  const [items, reps] = await fresh("Allocations", () => Promise.all([listAllocations(), listReps()]));
  const view = params.view === "list" || params.view === "dashboard" ? params.view : "board";
  return (
    <>
      {title}
      <AllocationsView initial={items} reps={reps.map((r) => ({ id: r.id, name: r.name }))} today={dayKey(Date.now(), dealership.timeZone)} startView={view} startNew={params.new === "1"} />
    </>
  );
}
