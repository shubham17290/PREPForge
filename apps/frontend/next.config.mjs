// Server-only upstream for same-origin `/api/*` requests from the browser.
// Never exposed to the client bundle; safe to point at an internal/private host.
// Pair with NEXT_PUBLIC_API_BASE_URL=/api/v1 so the HttpOnly SameSite=Lax
// session cookie stays first-party across Vercel + Render split deployments.
const apiProxyTarget = (
  process.env.API_PROXY_TARGET ||
  process.env.BACKEND_INTERNAL_URL ||
  process.env.API_INTERNAL_URL ||
  "http://127.0.0.1:4000"
)
  .trim()
  .replace(/\/+$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    if (!apiProxyTarget) return [];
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
