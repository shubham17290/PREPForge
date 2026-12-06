// Absolute site origin for metadata, robots and sitemap.
// Prefers NEXT_PUBLIC_APP_URL, then Vercel's production host, then localhost.
import { env } from "@/lib/env";

function resolveSiteUrl(): string {
  if (env.appBaseUrl) return env.appBaseUrl.replace(/\/+$/, "");
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercelHost) return `https://${vercelHost.replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}

export const SITE_URL = resolveSiteUrl();

/** Routes that are useful to search engines (everything else is behind auth). */
export const PUBLIC_ROUTES = ["/", "/login", "/register"] as const;
