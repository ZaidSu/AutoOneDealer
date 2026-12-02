import type { Metadata } from "next";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import SalesBoard from "@/components/sales/SalesBoard";
import { requirePageStaff } from "@/lib/auth/guard";
import { dbState, fresh } from "@/lib/db";
import { lotCars, recentSales } from "@/lib/sales";

export const metadata: Metadata = { title: "Sales" };
export const dynamic = "force-dynamic";

export default async function SalesPage() {
  await requirePageStaff();
  const header = <PageHeader title="Sales" description="Record a sale and see the customers who bought a car lately." />;
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Sales" /></>;
  const [sales, lot] = await fresh("Sales", () => Promise.all([recentSales(), lotCars()]));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  return <div className="max-w-6xl">{header}<SalesBoard sales={sales} lot={lot} today={today} /></div>;
}
