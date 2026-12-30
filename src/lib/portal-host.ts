// Which address is the customer portal. No Node imports: the middleware runs on the edge.
export const PORTAL_HOST = "pay.autoonemotorstx.com";

export function isPortalHost(host: string | null | undefined, portalHost = PORTAL_HOST): boolean {
  return Boolean(host) && String(host).toLowerCase().split(":")[0] === portalHost;
}

/** On the portal address, /payments really means /portal/payments. Returns the path to serve, or null to leave it alone. */
export function portalRewritePath(pathname: string): string | null {
  if (pathname === "/portal" || pathname.startsWith("/portal/")) return null;
  if (pathname.startsWith("/_next/")) return null;
  return `/portal${pathname === "/" ? "" : pathname}`;
}
