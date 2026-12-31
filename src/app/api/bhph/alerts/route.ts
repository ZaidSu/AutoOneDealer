// The bell in the finance header: late accounts, payments due today, and broken promises.
import { NextResponse } from "next/server";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { dollars } from "@/lib/bhph/money";
import { pendingClaims } from "@/lib/bhph/claims-store";
import { listLoans, summarize } from "@/lib/bhph/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return NextResponse.json({ items: [] }, { status: 403 });
  const today = todayInTexas();
  const loans = await listLoans();
  const sum = summarize(loans, today);
  const items: { id: string; text: string; href: string }[] = [];
  const claims = await pendingClaims().catch(() => []);
  if (claims.length) items.unshift({ id: "claims", text: `${claims.length} customer payment${claims.length === 1 ? "" : "s"} to confirm (Zelle or Cash App)`, href: "/payments" });
  if (sum.urgent.length) items.push({ id: "urgent", text: `${sum.urgent.length} URGENT: autopay failed, contact ${sum.urgent.length === 1 ? "this customer" : "these customers"}`, href: "/loans?view=urgent" });
  if (sum.late.length) items.push({ id: "late", text: `${sum.late.length} past-due account${sum.late.length === 1 ? "" : "s"}, ${dollars(sum.late.reduce((a, l) => a + l.money.lateCents, 0))} behind`, href: "/loans?view=late" });
  if (sum.dueToday.length) items.push({ id: "today", text: `${sum.dueToday.length} payment${sum.dueToday.length === 1 ? "" : "s"} due today`, href: "/finance" });
  if (sum.brokenPromises.length) items.push({ id: "promises", text: `${sum.brokenPromises.length} broken promise${sum.brokenPromises.length === 1 ? "" : "s"} to pay`, href: "/loans?view=late" });
  return NextResponse.json({ claims: claims.length, urgent: sum.urgent.length, late: sum.late.length, dueToday: sum.dueToday.length, items });
}
