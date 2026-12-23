import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = SITE_URL.replace(/\/+$/, "");
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/signin", "/signup", "/privacy", "/terms", "/pos", "/templates", "/calculator"],
      disallow: ["/api/", "/verify", "/billing", "/admin", "/onboarding"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
