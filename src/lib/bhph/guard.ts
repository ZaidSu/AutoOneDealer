// Every Buy Here Pay Here page calls this first: signed in, and a role that may see loans.
import { redirect } from "next/navigation";
import { can } from "@/lib/auth/access";
import { requirePageStaff } from "@/lib/auth/guard";

export async function requireLoansStaff() {
  const staff = await requirePageStaff();
  if (!can.viewLoans(staff.role)) redirect("/dashboard");
  return staff;
}
