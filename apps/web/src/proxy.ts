import { NextResponse, type NextRequest } from "next/server";
import { isAllowedRequestOrigin } from "./lib/same-origin";

const APP_ORIGIN = new URL(process.env.APP_URL ?? "http://localhost:3100").origin;
const SESSION_COOKIES = ["__Host-qp.session_token", "qp.session_token"];
const PROTECTED_PREFIXES = ["/dashboard", "/admin"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // CSRF: every state-changing API call must come from the app itself (see same-origin.ts).
  if (pathname.startsWith("/api/") && !isAllowedRequestOrigin(request, APP_ORIGIN)) {
    return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
  }

  // Fast redirect for signed-out visitors. Pages still verify the session themselves.
  if (
    PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) &&
    !SESSION_COOKIES.some((name) => request.cookies.has(name))
  ) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*", "/dashboard/:path*", "/admin/:path*"],
};
