// Staff landing page: choose In-House Financing or Customer Management. Salespeople don't see financing, so they go straight to the AI side.
import { redirect } from "next/navigation";
import { Inter } from "next/font/google";
import StartBoxes from "@/components/start/StartBoxes";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { dbState } from "@/lib/db";
import { pendingClaims } from "@/lib/bhph/claims-store";
import { listLoans } from "@/lib/bhph/store";
import { summarize } from "@/lib/bhph/store";
import { todayInTexas } from "@/lib/bhph/loan-math";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const dynamic = "force-dynamic";

export default async function Home() {
  const staff = await getStaffSession();
  if (!staff) redirect("/login");
  if (!can.viewLoans(staff.role)) redirect("/dashboard");
  const today = todayInTexas();
  let finance: { open: number; late: number; dueWeek: number; urgent: number; claims: number } | null = null;
  try {
    if ((await dbState()) === "ready") {
      const s = summarize(await listLoans(), today);
      finance = { open: s.open.length, late: s.late.length, dueWeek: s.dueWeek.length, urgent: s.urgent.length, claims: (await pendingClaims().catch(() => [])).length };
    }
  } catch { /* the cards still work without the numbers */ }
  const parts = staff.name.trim().split(/\s+/);
  const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date());
  return <div className={inter.variable}><StartBoxes data={{ name: parts[0] ?? "", initials: ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase(), role: staff.role, dateLabel, canFinance: true, finance }} /></div>;
}

export const maxDuration = 45;
