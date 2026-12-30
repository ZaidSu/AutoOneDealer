// Header search: financing accounts by name, phone, car, last 6 of the VIN, stock number or account number. Only roles that may see loans.
import { NextResponse, type NextRequest } from "next/server";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { listLoans } from "@/lib/bhph/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const staff = await getStaffSession();
  if (!staff || !can.viewLoans(staff.role)) return NextResponse.json({ hits: [] }, { status: 403 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 60);
  if (q.length < 2) return NextResponse.json({ hits: [] });
  const digits = q.replace(/\D/g, "");
  const loans = await listLoans();
  const hits = loans
    .filter((l) => l.customerName.toLowerCase().includes(q) || l.vehicle.toLowerCase().includes(q) || (l.vinEnding ?? "").toLowerCase().includes(q) || (l.stockNumber ?? "").toLowerCase() === q ||
      l.accountNo.toLowerCase().includes(q) || (digits.length >= 3 && (l.phone ?? "").includes(digits)))
    .slice(0, 8)
    .map((l) => ({ id: l.id, name: l.customerName, vehicle: l.vehicle, vinEnding: l.vinEnding, word: l.word }));
  return NextResponse.json({ hits });
}
