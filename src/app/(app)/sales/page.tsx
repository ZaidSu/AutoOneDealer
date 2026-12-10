import type { Metadata } from "next";
import DbNotice from "@/components/ui/DbNotice";
import PageHeader from "@/components/ui/PageHeader";
import SalesBoard from "@/components/sales/SalesBoard";
import { requirePageStaff } from "@/lib/auth/guard";
import { dbState, fresh } from "@/lib/db";
import { lotCars, recentSales } from "@/lib/sales";
import { listCars } from "@/lib/inventory/store";
import { BackOnLot, RemoveCar } from "@/components/inventory/InventoryActions";

export const metadata: Metadata = { title: "Sales" };
export const dynamic = "force-dynamic";

export default async function SalesPage() {
  await requirePageStaff();
  const header = <PageHeader title="Sales" description="Record a sale, see the customers who bought a car lately, and check the cars that left your website." />;
  const state = await dbState();
  if (state !== "ready") return <>{header}<DbNotice state={state} what="Sales" /></>;
  const [sales, lot, soldCars] = await fresh("Sales", () => Promise.all([recentSales(), lotCars(), listCars("sold", 200)]));
  const noBuyer = soldCars.filter((c) => !c.soldCustomerKey);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  const usd = (n: number | null | undefined) => (n == null ? "price unknown" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }));
  const when = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : "date unknown");
  return (
    <div className="max-w-6xl">
      {header}
      <SalesBoard sales={sales} lot={lot} today={today} />
      {noBuyer.length > 0 && (
        <section aria-labelledby="no-buyer" className="mt-10">
          <h2 id="no-buyer" className="section-title">Sold cars with no buyer saved <span className="text-muted">{noBuyer.length}</span></h2>
          <p className="mb-3 mt-1 text-sm text-muted">
            AutoDash moves a car here on its own when it disappears from your website. If it sold, use Record a sale above and type the same VIN: this car is
            used and the buyer is saved. If it didn&apos;t sell (it was only taken down), click Not sold to put it back on the lot. Not your car? Delete it.
          </p>
          <div className="panel overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[15px]">
              <thead className="border-b border-line text-sm text-muted"><tr><th className="px-4 py-2.5 font-semibold">Car</th><th className="px-4 py-2.5 font-semibold">Price</th><th className="px-4 py-2.5 font-semibold">Left the website</th><th className="px-4 py-2.5 font-semibold">VIN</th><th className="px-4 py-2.5" /></tr></thead>
              <tbody className="divide-y divide-line">
                {noBuyer.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 font-medium">{c.title}</td>
                    <td className="px-4 py-2.5 tabular-nums">{usd(c.soldPrice ?? c.price)}</td>
                    <td className="px-4 py-2.5 text-muted">{when(c.soldAt)}</td>
                    <td className="px-4 py-2.5 font-mono text-sm text-muted">{c.vin ?? "not read yet"}</td>
                    <td className="px-4 py-2.5 text-right"><span className="inline-flex gap-2"><BackOnLot id={c.id} /><RemoveCar id={c.id} /></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
