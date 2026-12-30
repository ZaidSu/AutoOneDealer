// CSV downloads for Buy Here Pay Here. Same rule as the pages: only roles that may see loans. No card, bank, license or Social Security numbers exist here.
import { NextResponse, type NextRequest } from "next/server";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { todayInTexas } from "@/lib/bhph/loan-math";
import { isDay } from "@/lib/bhph/money";
import { toCsv } from "@/lib/bhph/csv";
import { monthRange } from "@/lib/bhph/reports-core";
import { listLoans, paymentsBetween } from "@/lib/bhph/store";

export const dynamic = "force-dynamic";
const plain = (cents: number) => (cents / 100).toFixed(2);

export async function GET(req: NextRequest, ctx: { params: Promise<{ kind: string }> }) {
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { kind } = await ctx.params;
  const today = todayInTexas();
  let body: string;

  if (kind === "payments") {
    const m = monthRange(today);
    const q = req.nextUrl.searchParams;
    let from = q.get("from") ?? m.from, to = q.get("to") ?? m.to;
    if (!isDay(from) || !isDay(to)) { from = m.from; to = m.to; }
    if (from > to) [from, to] = [to, from];
    const rows = await paymentsBetween(from, to);
    body = toCsv(["Receipt", "Date paid", "Customer", "Car", "Amount", "How paid", "Reference", "Taken by", "Voided", "Void reason"],
      rows.map((r) => [r.receiptNo, r.paidOn, r.customerName, r.vehicle, plain(r.amountCents), r.method, r.reference, r.takenBy, r.voided ? "VOID" : "", r.voidReason]));
  } else if (kind === "loans" || kind === "late") {
    let loans = await listLoans();
    if (kind === "late") loans = loans.filter((l) => (l.state === "active" || l.state === "on_hold") && l.money.daysLate > 0).sort((a, b) => b.money.daysLate - a.money.daysLate);
    body = toCsv(["Customer", "Phone", "Car", "VIN", "Status", "Days late", "Behind", "Payment", "How often", "Next due", "Left to pay", "Last paid"],
      loans.map((l) => [l.customerName, l.phone, l.vehicle, l.vin ?? "", l.word, l.money.daysLate, plain(l.money.lateCents), plain(l.paymentCents), l.frequency, l.money.next?.due ?? "", plain(l.money.leftCents), l.lastPaidOn ?? ""]));
  } else return NextResponse.json({ error: "Unknown file" }, { status: 404 });

  return new NextResponse(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="bhph-${kind}-${today}.csv"`, "cache-control": "no-store" } });
}
