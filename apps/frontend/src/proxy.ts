// Next.js 16 network boundary (`proxy.ts`, formerly `middleware.ts`).
// Generates a per-request CSP nonce, forwards the policy into App Router SSR so
// Next nonces its own scripts, and emits CSP + Permissions-Policy (+ HSTS on
// HTTPS) on document responses. Runs on Node.js runtime by default in Next 16.

import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce, PERMISSIONS_POLICY } from "@/lib/csp";

function resolveApiOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (!raw || raw.startsWith("/")) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

export default function proxy(request: NextRequest): NextResponse {
  const nonce = createNonce();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const isHttps = forwardedProto
    ? forwardedProto === "https"
    : request.nextUrl.protocol === "https:";
  const isDev = process.env.NODE_ENV !== "production";

  const csp = buildCsp({
    nonce,
    isDev,
    isHttps,
    apiOrigin: resolveApiOrigin(),
    isVercelPreview: process.env.VERCEL_ENV === "preview",
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Permissions-Policy", PERMISSIONS_POLICY);
  if (!isDev && isHttps) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=63072000; includeSubDomains; preload",
    );
  }
  return response;
}

export const config = {
  matcher: [
    // Document navigations only — static assets, image optimizer, icons, and
    // proxied `/api/*` backend responses keep their own cache/content headers.
    {
      source:
        "/((?!api/|_next/static|_next/image|favicon\\.ico|icon\\.svg|robots\\.txt|sitemap\\.xml).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
