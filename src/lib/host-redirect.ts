// The old address (auto-one-dealer.vercel.app) sends people to the staff address.
// Only that one host is redirected, so preview links and local runs keep working.
// /api is left alone so Twilio, Stripe, cron and Google sign-in calls to the old address still work.
export const OLD_HOST = "auto-one-dealer.vercel.app";
export const STAFF_HOST = "staff.autoonemotorstx.com";

export function staffRedirectTarget(host: string | null, method: string, pathname: string, search: string): string | null {
  if (!host || host.toLowerCase().split(":")[0] !== OLD_HOST) return null;
  if (method !== "GET" && method !== "HEAD") return null;
  if (pathname.startsWith("/api/") || pathname === "/api" || pathname.startsWith("/_next/")) return null;
  return `https://${STAFF_HOST}${pathname}${search}`;
}
