import { NextResponse, type NextRequest } from "next/server";
import { staffRedirectTarget } from "./lib/host-redirect";

export function middleware(req: NextRequest) {
  const to = staffRedirectTarget(req.headers.get("host"), req.method, req.nextUrl.pathname, req.nextUrl.search);
  return to ? NextResponse.redirect(to, 308) : NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
