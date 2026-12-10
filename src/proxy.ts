// Runs before every API request (Next.js 16 "proxy", formerly middleware).
// One job: a write that another website sent is refused before it reaches a route.

import { NextResponse, type NextRequest } from "next/server";
import { crossSiteWrite } from "@/lib/auth/origin";

export function proxy(request: NextRequest) {
  if (crossSiteWrite(request.method, request.headers)) {
    return NextResponse.json({ error: "cross_site", message: "Requests from other websites are not allowed" }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: "/api/:path*" };
