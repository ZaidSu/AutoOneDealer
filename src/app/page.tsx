// "Auto One Dashboard": the first page after signing in. Owners and managers choose Buy Here Pay Here or the AI Customer
// Management System. Salespeople don't see loans, so they go straight to the AI side.
import { redirect } from "next/navigation";
import StartBoxes from "@/components/start/StartBoxes";
import { can } from "@/lib/auth/access";
import { getStaffSession } from "@/lib/auth/session";
import { dealership } from "@/lib/dealership";

export const dynamic = "force-dynamic";

export default async function Home() {
  const staff = await getStaffSession();
  if (!staff) redirect("/login");
  if (!can.viewLoans(staff.role)) redirect("/dashboard");
  return <StartBoxes name={staff.name.split(" ")[0] ?? ""} dealershipName={dealership.name} />;
}

export const maxDuration = 45;
