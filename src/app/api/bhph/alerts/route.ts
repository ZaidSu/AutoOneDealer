// The bell in the finance header: late accounts, payments due today, and titles that have been out too long.
import { NextResponse } from "next/server";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { dollars } from "@/lib/bhph/money";
import { listLoans, summarize } from "@/lib/bhph/store";
import { OUT_TOO_LONG_DAYS } from "@/lib/bhph/titles-core";
import { listTitles, summarizeTitles } from "@/lib/bhph/titles-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return NextResponse.json({ items: [] }, { status: 403 });
  const today = todayInTexas();
  const [loans, titles] = await Promise.all([listLoans(), listTitles()]);
  const sum = summarize(loans, today);
  const t = summarizeTitles(titles);
  const items: { id: string; text: string; href: string }[] = [];
  if (sum.late.length) items.push({ id: "late", text: `${sum.late.length} past-due account${sum.late.length === 1 ? "" : "s"}, ${dollars(sum.late.reduce((a, l) => a + l.money.lateCents, 0))} behind`, href: "/loans?view=late" });
  if (sum.dueToday.length) items.push({ id: "today", text: `${sum.dueToday.length} payment${sum.dueToday.length === 1 ? "" : "s"} due today`, href: "/finance" });
  if (sum.brokenPromises.length) items.push({ id: "promises", text: `${sum.brokenPromises.length} broken promise${sum.brokenPromises.length === 1 ? "" : "s"} to pay`, href: "/loans?view=late" });
  if (sum.unreleased.length) items.push({ id: "unreleased", text: `${sum.unreleased.length} paid off, title not released`, href: "/loans" });
  if (t.outTooLong.length) items.push({ id: "titles", text: `${t.outTooLong.length} title${t.outTooLong.length === 1 ? "" : "s"} out more than ${OUT_TOO_LONG_DAYS} days`, href: "/titles" });
  return NextResponse.json({ late: sum.late.length, dueToday: sum.dueToday.length, titlesOut: t.out.length, items });
}
