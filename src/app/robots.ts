import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = SITE_URL.replace(/\/+$/, "");
  return {
    rules: {
      userAgent: "*",
      allow: [
        "/",
        "/why-us",
        "/compare",
        "/employee",
        "/midland-odessa-payroll",
        "/restaurant-retail-payroll-pos",
        "/trust",
        "/signin",
        "/signup",
        "/privacy",
        "/terms",
        "/pos",
        "/templates",
        "/calculator",
      ],
      disallow: [
        "/api/",
        "/verify",
        "/forgot-password",
        "/reset-password",
        "/billing",
        "/admin",
        "/onboarding",
        "/dashboard",
        "/payroll",
        "/my-hr",
        "/notifications",
        "/my-pay",
        "/schedule",
        "/clock",
        "/timesheet-analytics",
        "/corrective-actions",
        "/maintenance",
        "/timesheets",
        "/pto",
        "/employees",
        "/hiring",
        "/reports",
        "/settings",
      ],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
