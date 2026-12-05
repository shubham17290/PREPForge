/** @type {import('next').NextConfig} */
// Server-only upstream for same-origin `/api/*` requests from the browser.
// Never exposed to the client bundle; safe to point at an internal/private host.
const backendOrigin = (
  process.env.BACKEND_INTERNAL_URL ||
  process.env.API_INTERNAL_URL ||
  "http://127.0.0.1:4000"
).replace(/\/+$/, "");

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
