// "View as customer": staff open the customer's portal exactly as that customer sees it (read-only, 30 minutes).
import { NextResponse, type NextRequest } from "next/server";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { clearPreview, setPreview } from "@/lib/bhph/portal-session";
import { getLoanDetail } from "@/lib/bhph/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return NextResponse.redirect(new URL("/", req.url));
  const id = req.nextUrl.searchParams.get("a") ?? "";
  if (req.nextUrl.searchParams.get("exit")) {
    await clearPreview();
    return NextResponse.redirect(new URL(/^[0-9a-f-]{36}$/i.test(id) ? `/loans/${id}` : "/loans", req.url));
  }
  const d = /^[0-9a-f-]{36}$/i.test(id) ? await getLoanDetail(id) : null;
  if (!d || !d.loan.phone) return NextResponse.redirect(new URL(`/loans/${/^[0-9a-f-]{36}$/i.test(id) ? id : ""}`, req.url));
  await setPreview(d.loan.phone, d.loan.id, d.loan.customerName.trim().split(/\s+/)[0] || "the customer");
  return NextResponse.redirect(new URL(`/portal?a=${d.loan.id}`, req.url));
}
