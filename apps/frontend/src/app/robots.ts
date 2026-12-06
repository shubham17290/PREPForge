import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/login", "/register"],
      disallow: [
        "/admin",
        "/dashboard",
        "/practice",
        "/results",
        "/questions",
        "/history",
        "/bookmarks",
        "/mistakes",
        "/analytics",
        "/notes",
        "/profile",
        "/subjects",
        "/reset-password",
        "/api",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
