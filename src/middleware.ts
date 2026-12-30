import { NextResponse, type NextRequest } from "next/server";
import { staffRedirectTarget } from "./lib/host-redirect";
import { isPortalHost, PORTAL_HOST, portalRewritePath } from "./lib/portal-host";

export function middleware(req: NextRequest) {
  const host = req.headers.get("host");
  // pay.autoonemotorstx.com is the customer portal and nothing else: its paths are served from /portal, and no staff API is reachable there.
  if (isPortalHost(host, (process.env.PORTAL_HOST || PORTAL_HOST).toLowerCase())) {
    const path = req.nextUrl.pathname;
    if (path.startsWith("/api/")) return new NextResponse("Not found", { status: 404 });
    const to = portalRewritePath(path);
    if (!to) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = to;
    return NextResponse.rewrite(url);
  }
  const to = staffRedirectTarget(host, req.method, req.nextUrl.pathname, req.nextUrl.search);
  return to ? NextResponse.redirect(to, 308) : NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
