/**
 * Passes the requested path to server components (x-ch-path), so role checks know which screen is opened.
 * The header is always overwritten here, so a browser cannot set it.
 */
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-ch-path", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|manifest|sw.js|.*\\.(?:png|jpg|jpeg|svg|ico|webmanifest)$).*)"],
};
