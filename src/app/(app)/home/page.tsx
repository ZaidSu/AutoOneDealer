// The first page after signing in: what happened since 6 PM yesterday and what's coming up today.
import type { Metadata } from "next";
import TourPrompt from "@/components/layout/TourPrompt";
import TodayView from "@/components/today/TodayView";
import DbNotice from "@/components/ui/DbNotice";
import { requirePageStaff } from "@/lib/auth/guard";
import { dbState, fresh } from "@/lib/db";
import { dealership } from "@/lib/dealership";
import { todayData } from "@/lib/today";

export const metadata: Metadata = { title: "What's happening today" };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const staff = await requirePageStaff();
  const now = Date.now();
  const dateLine = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: dealership.timeZone }).format(now);
  const header = (
    <>
    <TourPrompt />
    <header className="mb-6">
      <p className="text-[15px] font-medium text-muted">{dateLine}</p>
      <h1 className="page-title mt-0.5">What&apos;s happening today</h1>
      <p className="mt-1 text-muted">Here&apos;s everything since 6 PM yesterday and what&apos;s going on today.</p>
    </header>
    </>
  );
  const state = await dbState();
  if (state !== "ready") return <div className="mx-auto max-w-6xl">{header}<DbNotice state={state} what="Today's summary" /></div>;
  const data = await fresh("Today", () => todayData(now), 8000, 15000).catch(() => null);
  if (!data) return <div className="mx-auto max-w-6xl">{header}<DbNotice state="unreachable" what="Today's summary" /></div>;
  return (
    <div className="mx-auto max-w-6xl">
      {header}
      <TodayView
        now={now}
        me={staff.name}
        conversations={data.conversations}
        totals={data.totals}
        appointments={data.appointments.map((a) => ({ id: a.id, name: a.customerName, phone: a.phone, vehicle: a.vehicle, repName: a.repName, customerKey: a.customerKey, startsAt: a.startsAt.getTime(), status: a.status }))}
      />
    </div>
  );
}
