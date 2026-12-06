import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  const base = (env.appBaseUrl ?? "https://prepforge.app").replace(/\/+$/, "");
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/login", "/register", "/reset-password"],
      disallow: [
        "/dashboard",
        "/practice",
        "/results",
        "/questions",
        "/history",
        "/analytics",
        "/subjects",
        "/bookmarks",
        "/mistakes",
        "/notes",
        "/profile",
        "/admin",
        "/api/",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
