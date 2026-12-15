import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, cspMode } from "@/server/security/csp";

/**
 * Next.js 16 "proxy" (ex middleware): nonce per richiesta e CSP (SPEC §9).
 * Next legge il nonce dalla CSP della request e lo applica ai suoi script inline.
 * Da non confondere con la route /api/proxy.
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = randomBytes(16).toString("base64");
  const csp = buildCsp(cspMode(process.env.NODE_ENV), nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Tutte le pagine; esclusi API, asset statici e prefetch (nessun HTML da proteggere).
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
