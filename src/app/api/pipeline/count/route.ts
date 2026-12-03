// How many customers are waiting on someone (New, Urgent follow-up, Follow up), for the red number next to "Pipeline".
import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, validateStaff } from "@/lib/auth/session";
import { dbState } from "@/lib/db";
import { pipelineCounts } from "@/lib/pipeline/store";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function GET(req: NextRequest) {
  if (!validateStaff(req.cookies.get(STAFF_COOKIE)?.value)) return NextResponse.json({ error: "signed out" }, { status: 401 });
  if ((await dbState()) !== "ready") return NextResponse.json({ count: 0 });
  try {
    const c = await pipelineCounts();
    return NextResponse.json({ count: c.new + c.urgent + c.followUp, ...c });
  } catch {
    return NextResponse.json({ count: 0 });
  }
}
