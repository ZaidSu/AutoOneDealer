"use server";
import { revalidatePath } from "next/cache";
import { getStaffSession } from "@/lib/auth/session";
import { isPeriod } from "@/lib/bhph/finbill-core";
import { markFinPaid, markFinUnpaid } from "@/lib/bhph/finbill-store";

type R = { ok: true } | { ok: false; error: string };
// Only the developer account (the business that bills the dealership) records whether a bill was paid.
async function dev(): Promise<string | null> {
  const s = await getStaffSession();
  return s && s.role === "developer" ? s.email : null;
}
export async function markFinPaidAction(period: string, method: string, note: string): Promise<R> {
  if (!(await dev())) return { ok: false, error: "Only the account that bills the dealership can do this." };
  if (!isPeriod(period)) return { ok: false, error: "Refresh the page and try again." };
  const ok = await markFinPaid(period, method.trim() || "Other", note.trim() || null);
  revalidatePath("/finance/billing");
  return ok ? { ok: true } : { ok: false, error: "That bill is already marked paid." };
}
export async function markFinUnpaidAction(period: string): Promise<R> {
  if (!(await dev())) return { ok: false, error: "Only the account that bills the dealership can do this." };
  if (!isPeriod(period)) return { ok: false, error: "Refresh the page and try again." };
  await markFinUnpaid(period);
  revalidatePath("/finance/billing");
  return { ok: true };
}
