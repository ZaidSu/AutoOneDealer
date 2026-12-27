// Everything the Dashboard shows, as JSON: today's appointments and what came in since last night.
// The page shows the browser's saved copy first, then this.
import { waitingPeople } from "@/lib/ai/waiting";
import { todayData } from "@/lib/today";
import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, validateStaff } from "@/lib/auth/session";
import { dbState } from "@/lib/db";
import { appointmentsBetween, leadCounts } from "@/lib/db/data";
import { dealership, greeting } from "@/lib/dealership";
import { queryLeads } from "@/lib/leads/store";
import { aiConfigured } from "@/lib/ai/claude";
import { replyCounts } from "@/lib/ai/replies";
import { textCounts } from "@/lib/sms";
import { repliesSince } from "@/lib/ai/followups";
import { pipelineCounts, syncPipeline, topToReach } from "@/lib/pipeline/store";
import { listReps } from "@/lib/db/data";
import { attempt } from "@/lib/utils/safe";
import { addDays, dayKey, zonedToUtc } from "@/lib/utils/time";

export const dynamic = "force-dynamic";
export const maxDuration = 45;
const tz = dealership.timeZone;

export async function GET(req: NextRequest) {
  const staff = validateStaff(req.cookies.get(STAFF_COOKIE)?.value);
  if (!staff) return NextResponse.json({ error: "signed out" }, { status: 401 });
  const state = await dbState();
  const dbReady = state === "ready";
  const today = dayKey(Date.now(), tz);
  // "Since last night": from 6 PM the day before (the store closes at 7 PM), Dallas time.
  const since = zonedToUtc(addDays(today, -1), dealership.overnightFrom, tz)!;
  const dayStart = zonedToUtc(today, "00:00", tz)!;
  const dayEnd = zonedToUtc(addDays(today, 1), "00:00", tz)!;

  // Each part loads on its own, so one problem can't take the whole page down.
  const [apptsR, countsR, latestR, aiR, repliesR, todoR, todayR] = dbReady
    ? await Promise.all([
        attempt("Today's appointments", () => appointmentsBetween(dayStart, dayEnd, null), null),
        attempt("Counts", () => leadCounts(since, since), null),
        attempt("Latest leads", async () => (await queryLeads({ since, limit: 30 })).leads, []),
        attempt("AI replies", async () => {
          const [e, t, w] = await Promise.all([replyCounts(since), textCounts(since), waitingPeople()]);
          return { waiting: w.people, sent: e.sent, texts: t.sent };
        }, { waiting: 0, sent: 0, texts: 0 }),
        attempt("Customer replies", () => repliesSince(since), []),
        attempt("Pipeline", async () => {
          await syncPipeline().catch(() => null);
          const [c, top, reps] = await Promise.all([pipelineCounts(), topToReach(5), listReps()]);
          return { ...c, top: top.map((t) => ({ ...t, repName: reps.find((r) => r.id === t.repId)?.name ?? null })) };
        }, null),
        attempt("Who the AI talked to", async () => {
          const t = await todayData(Date.now());
          if (!t) return null;
          return {
            conversations: t.conversations, totals: t.totals,
            week: t.appointments.map((a) => ({ id: a.id, name: a.customerName, phone: a.phone, vehicle: a.vehicle, repName: a.repName, customerKey: a.customerKey, startsAt: a.startsAt.getTime(), status: a.status })),
          };
        }, null),
      ])
    : [];
  const problems = [apptsR, countsR, latestR].map((r) => r?.error).filter(Boolean) as string[];
  const counts = countsR?.data ?? null;

  return NextResponse.json({
    state, dbReady, tz, greeting: greeting(), firstName: staff.name.split(" ")[0], problems,
    since: since.getTime(),
    counts: counts ? { leads: counts.leadsToday, applications: counts.appsToday } : null,
    latest: latestR?.data ?? [],
    replies: repliesR?.data ?? [],
    pipeline: todoR?.data ?? null,
    today: todayR?.data ?? null,
    appointmentsToday: apptsR?.data?.filter((a) => a.status !== "canceled").map((a) => ({ ...a, startsAt: a.startsAt.getTime(), endsAt: undefined })) ?? null,
    // Texts come later; emails are real once the AI key is set.
    ai: { enabled: aiConfigured(), emails: aiR?.data?.sent ?? 0, waiting: aiR?.data?.waiting ?? 0, texts: aiR?.data?.texts ?? 0 },
  });
}
