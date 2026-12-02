import type { Metadata } from "next";
import Link from "next/link";
import TrainingForm from "@/components/ai/TrainingForm";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import { getAiTraining, getDealershipInfo } from "@/lib/ai/settings";
import { auditTraining } from "@/lib/ai/training-audit";
import { can } from "@/lib/auth/access";
import { requirePageStaff } from "@/lib/auth/guard";
import { dbState, fresh } from "@/lib/db";

export const metadata: Metadata = { title: "Train your AI" };
export const dynamic = "force-dynamic";

export default async function TrainAiPage() {
  const staff = await requirePageStaff();
  const state = await dbState();
  const header = <PageHeader title="Train your AI" description="Teach the AI how the dealership talks to customers. It follows this, plus the dealership info, whenever it replies." />;
  if (state !== "ready") return <>{header}<DbNotice state={state} what="AI training" /></>;
  const [training, info] = await fresh("AI training", () => Promise.all([getAiTraining(), getDealershipInfo()]));
  const notes = auditTraining({ instructions: training.instructions, qa: training.qa, address: info.address, phone: info.phone, links: info.linkList });
  return (
    <div className="max-w-3xl">
      {header}
      {notes.length > 0 && (
        <section aria-labelledby="cleanup" className="panel mb-6 border-l-4 border-l-[#f08c00] p-5">
          <h2 id="cleanup" className="text-[17px] font-semibold">Clean-up suggestions <span className="text-muted">{notes.length}</span></h2>
          <p className="mt-1 text-sm text-muted">
            The AI reads everything here on every message. These lines repeat something it already knows from{" "}
            <Link href="/ai/dealership" className="font-semibold text-azure underline">Dealership info</Link>, are in twice, or go against its safety rules. Removing them makes its answers more consistent. Nothing is changed for you.
          </p>
          <ul className="mt-3 grid gap-2">
            {notes.slice(0, 25).map((n, i) => (
              <li key={i} className="rounded-lg bg-paper p-3 ring-1 ring-line">
                <p className="text-sm font-semibold">{n.where === "question" ? "Question: " : "Instructions: "}<span className="font-normal">&ldquo;{n.text.length > 140 ? `${n.text.slice(0, 140)}…` : n.text}&rdquo;</span></p>
                <p className="mt-0.5 text-sm text-muted">{n.why}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <TrainingForm initial={training} canEdit={can.editAiSettings(staff.role)} />
    </div>
  );
}
