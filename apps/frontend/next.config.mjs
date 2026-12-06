// Server-only upstream for same-origin `/api/*` requests from the browser.
// Never exposed to the client bundle; safe to point at an internal/private host.
// Pair with NEXT_PUBLIC_API_BASE_URL=/api/v1 so the HttpOnly SameSite=Lax
// session cookie stays first-party across Vercel + Render split deployments.
const LOCAL_API = "http://127.0.0.1:4000";
const rawTarget = (
  process.env.API_PROXY_TARGET ||
  process.env.BACKEND_INTERNAL_URL ||
  process.env.API_INTERNAL_URL ||
  ""
)
  .trim()
  .replace(/\/+$/, "");

// Accept "api.example.com" as well as "https://api.example.com".
const configuredTarget =
  rawTarget && !/^https?:\/\//i.test(rawTarget) ? `https://${rawTarget}` : rawTarget;
if (configuredTarget !== rawTarget) {
  console.warn(`[next.config] API_PROXY_TARGET has no scheme; using "${configuredTarget}".`);
}

// The browser only goes through the proxy when the API base is same-origin
// ("/api/v1", the default). An absolute NEXT_PUBLIC_API_BASE_URL bypasses it.
const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1").trim();
const usesProxy = apiBase.startsWith("/");

// A hosted build without a proxy target would forward every /api call to
// localhost and fail at runtime. Shout about it in the build log; set
// REQUIRE_API_PROXY_TARGET=1 to make it a hard build failure instead.
if (!configuredTarget && usesProxy) {
  const message =
    "[next.config] API_PROXY_TARGET is not set, so /api/* proxies to " +
    `${LOCAL_API}. On a hosted deployment every API call will fail — set ` +
    "API_PROXY_TARGET=https://<your-api-host> (no trailing slash) in the deployment env.";
  if (process.env.REQUIRE_API_PROXY_TARGET === "1") throw new Error(message);
  if (process.env.VERCEL) console.warn(`\n⚠️  ${message}\n`);
}

const apiProxyTarget = configuredTarget || LOCAL_API;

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
