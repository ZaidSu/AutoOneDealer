import type { Metadata } from "next";
import AiScheduleForm from "@/components/ai/AiScheduleForm";
import CheckInSettings from "@/components/ai/CheckInSettings";
import PurchaseFollowupSettings from "@/components/ai/PurchaseFollowupSettings";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import { can } from "@/lib/auth/access";
import { requirePageStaff } from "@/lib/auth/guard";
import { getCheckInSettings } from "@/lib/ai/checkins";
import { describeSchedule, getAiSchedule } from "@/lib/ai/schedule";
import { dbState, fresh } from "@/lib/db";
import { getAutoText, getPurchaseFollowup } from "@/lib/sms";
import { twilioConfigured } from "@/lib/sms/twilio";

export const metadata: Metadata = { title: "Automations" };
export const dynamic = "force-dynamic";

export default async function AutomationsPage() {
  const staff = await requirePageStaff();
  const header = <PageHeader title="Automations" description="Things the AI does on its own." />;
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Automations" /></>;
  const settings = await fresh("Automations", () => getPurchaseFollowup());
  const [autoText, schedule, checkIns] = await Promise.all([getAutoText(), getAiSchedule(), getCheckInSettings()]);
  const canChange = can.editAiSettings(staff.role);

  return (
    <div className="max-w-4xl">
      {header}
      <section aria-labelledby="hours" className="panel p-5">
        <h2 id="hours" className="text-lg font-semibold">When the AI works</h2>
        <p className="mt-1 text-sm text-muted">
          The AI writes and sends emails and texts only on these days and between these times (Dallas time). Right now: {describeSchedule(schedule)}.
          Anything that arrives outside these hours waits until the AI is working again.
        </p>
        <div className="mt-4 border-t border-line pt-4"><AiScheduleForm initial={schedule} canChange={canChange} /></div>
      </section>

      <section aria-labelledby="checkins" className="panel mt-8 p-5">
        <h2 id="checkins" className="text-lg font-semibold">Follow up when a customer goes quiet</h2>
        <p className="mt-1 text-sm text-muted">
          If someone doesn&apos;t answer, the AI checks back <b>twice</b>, by text or email, then leaves them alone for good.
          It stays out if your team already wrote or called, or if they asked for a person, booked a visit, bought, said no or replied STOP.
          Follow-ups only go out when the AI is working, between 8 AM and 9 PM. If automatic sending is off, they wait for someone to click Send.
        </p>
        <div className="mt-4 border-t border-line pt-4"><CheckInSettings initial={checkIns} canChange={canChange} /></div>
      </section>

      <section aria-labelledby="pf" className="panel mt-8 p-5">
        <h2 id="pf" className="text-lg font-semibold">Follow up after a purchase</h2>
        <p className="mt-1 text-sm text-muted">
          When you mark a customer <b>Purchased</b> (or add them with &ldquo;They already bought a car&rdquo;), the AI texts them a few days later to ask how the car is doing. Each customer gets one text.
          {" "}{autoText ? `Automatic texting is on, so it sends by itself ${describeSchedule(schedule)}.` : "Automatic texting is off, so the AI writes it as a draft and someone clicks Send on the customer's page."}
          {!twilioConfigured() && " Nothing is sent until Twilio is connected; purchases made before then are texted once it is (if they're still within a few weeks)."}
        </p>
        <div className="mt-4 border-t border-line pt-4">
          <PurchaseFollowupSettings initialOn={settings.on} initialDays={settings.days} initialMessage={settings.message} canChange={canChange} />
        </div>
      </section>

    </div>
  );
}
