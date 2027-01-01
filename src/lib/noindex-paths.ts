/**
 * Signed-in app pages that must stay out of search engines.
 * Public marketing pages, /accessibility, /careers, /apply, and /templates are not listed.
 */
const PRIVATE_APP_PREFIXES = [
  "/admin",
  "/policies",
  "/security",
  "/directory",
  "/expenses",
  "/referrals",
  "/corrective-actions",
  "/payroll",
  "/garnishments",
  "/compliance",
  "/billing",
  "/schedule",
  "/timesheet-analytics",
  "/timesheets",
  "/clock",
  "/maintenance",
  "/my-hr",
  "/notifications",
  "/my-pay",
  "/pto",
  "/stats",
  "/hiring",
  "/company",
  "/compliance",
  "/audit",
  "/invites",
  "/promotions",
  "/benefits",
  "/clients",
  "/partner",
  "/migration",
  "/kiosk",
  "/contractors/international",
  "/paystubs",
  "/onboarding",
  "/dashboard",
  "/employees",
  "/reports",
  "/settings",
];

export const NOINDEX_ROBOTS_TAG = "noindex, nofollow";

/** True when the path is a private signed-in page (or an /api route) that should send X-Robots-Tag: noindex, nofollow. */
export function shouldNoIndexPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/api" || path.startsWith("/api/")) return true;
  return PRIVATE_APP_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}
