// The customer pipeline: every new customer and where they stand (New, Urgent follow-up, Follow up, Interested, Purchased,
// Dead deal), with a reason for every move and a record of who followed up with whom.
import type { Metadata } from "next";
import PipelineView from "@/components/pipeline/PipelineView";
import DbNotice from "@/components/ui/DbNotice";
import { requirePageStaff } from "@/lib/auth/guard";
import { dbState, fresh } from "@/lib/db";
import { listReps } from "@/lib/db/data";
import { rangeOf } from "@/lib/pipeline/rules";
import { listEvents, listPipeline, syncPipeline } from "@/lib/pipeline/store";

export const metadata: Metadata = { title: "Customer Board" };
export const dynamic = "force-dynamic";

export default async function PipelinePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePageStaff();
  const params = await searchParams;
  const state = await dbState();
  const title = (
    <header className="mb-4 flex flex-wrap items-center gap-3">
      <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-[#7048e8] text-white">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h4v12H4zM10 6h4v8h-4zM16 6h4v5h-4z" /></svg>
      </span>
      <div>
        <h1 className="page-title leading-tight">Customer Board</h1>
        <p className="text-sm text-muted">Every new customer and where they stand. Every move has a reason, from the team or the AI, so everyone can see what happened and who followed up.</p>
      </div>
    </header>
  );
  if (state !== "ready") return <>{title}<DbNotice state={state} what="The Customer Board" /></>;
  await syncPipeline().catch(() => null);
  const [cards, events, reps] = await fresh("Pipeline", () => Promise.all([listPipeline(), listEvents(0, 2000), listReps()]));
  return (
    <>
      {title}
      <PipelineView initial={cards} events={events} reps={reps.map((r) => ({ id: r.id, name: r.name }))}
        startView={params.view === "dashboard" ? "dashboard" : "board"} startRange={rangeOf(params.range)} startNew={params.new === "1"} />
    </>
  );
}
