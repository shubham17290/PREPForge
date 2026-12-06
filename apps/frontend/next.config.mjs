// Server-only upstream for same-origin `/api/*` requests from the browser.
// Never exposed to the client bundle; safe to point at an internal/private host.
// Pair with NEXT_PUBLIC_API_BASE_URL=/api/v1 so the HttpOnly SameSite=Lax
// session cookie stays first-party across Vercel + Render split deployments.
const LOCAL_API = "http://127.0.0.1:4000";
const configuredTarget = (
  process.env.API_PROXY_TARGET ||
  process.env.BACKEND_INTERNAL_URL ||
  process.env.API_INTERNAL_URL ||
  ""
)
  .trim()
  .replace(/\/+$/, "");

// The browser only goes through the proxy when the API base is same-origin
// ("/api/v1", the default). An absolute NEXT_PUBLIC_API_BASE_URL bypasses it.
const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1").trim();
const usesProxy = apiBase.startsWith("/");

// Fail closed on hosted production builds: silently proxying to localhost would
// ship a site where every API call 502s. Local `next build` / CI keep the
// localhost default; set REQUIRE_API_PROXY_TARGET=1 to enforce it elsewhere.
const mustHaveTarget =
  usesProxy &&
  (process.env.VERCEL_ENV === "production" ||
    process.env.REQUIRE_API_PROXY_TARGET === "1");

if (!configuredTarget && mustHaveTarget) {
  throw new Error(
    "[next.config] API_PROXY_TARGET is not set. Production builds proxy /api/* to the " +
      "backend and would otherwise fall back to http://127.0.0.1:4000. Set " +
      "API_PROXY_TARGET=https://<your-api-host> (no trailing slash) in the deployment env.",
  );
}
if (configuredTarget && !/^https?:\/\//.test(configuredTarget)) {
  throw new Error(
    `[next.config] API_PROXY_TARGET must start with http:// or https:// (got "${configuredTarget}").`,
  );
}
if (!configuredTarget && usesProxy && process.env.VERCEL) {
  console.warn(
    `[next.config] API_PROXY_TARGET is not set for this ${process.env.VERCEL_ENV ?? ""} build; ` +
      `/api/* will proxy to ${LOCAL_API} and fail.`,
  );
}

const apiProxyTarget = configuredTarget || LOCAL_API;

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
