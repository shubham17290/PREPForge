// When API_PROXY_TARGET is set (e.g. https://gate-pyq-backend.onrender.com),
// requests to /api/v1/* on the frontend origin are proxied to the backend.
// Pair it with NEXT_PUBLIC_API_BASE_URL=/api/v1 so the browser only ever talks
// to the frontend origin: the HttpOnly SameSite=Lax session cookie is then
// first-party and survives hosting the frontend and backend on different sites
// (Vercel + Render, …), which cross-site fetches with Lax cookies cannot do.
const apiProxyTarget = process.env.API_PROXY_TARGET?.trim().replace(/\/+$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    if (!apiProxyTarget) return [];
    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiProxyTarget}/api/v1/:path*`,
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
