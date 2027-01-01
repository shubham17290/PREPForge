// Server-only upstream for same-origin `/api/*` requests from the browser.
// Never exposed to the client bundle. Pair with NEXT_PUBLIC_API_BASE_URL=/api/v1
// so the HttpOnly SameSite=Lax session cookie stays first-party across
// Vercel + Render split deployments.
//
// Target resolution lives in ./api-proxy-target.mjs (unit-tested): local dev
// defaults to http://127.0.0.1:4000, but a hosted build (VERCEL set, or
// REQUIRE_API_PROXY_TARGET=1) now FAILS when the target is missing or
// localhost/private instead of silently shipping a proxy to 127.0.0.1 that
// 404s every API call at runtime.
import { resolveApiProxyTarget } from "./api-proxy-target.mjs";

const resolvedProxyTarget = resolveApiProxyTarget(process.env);
if (resolvedProxyTarget.schemeAdded) {
  console.warn(
    `[next.config] API_PROXY_TARGET has no scheme; using "${resolvedProxyTarget.target}".`,
  );
}
const apiProxyTarget = resolvedProxyTarget.target;

// Content-Security-Policy (per-request nonce + strict-dynamic on production) and
// Permissions-Policy are emitted by `src/proxy.ts` so App Router SSR scripts are
// nonced per request rather than relying on 'unsafe-inline'.

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiProxyTarget}/api/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
