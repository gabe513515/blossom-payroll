const PUBLIC_EXACT = new Set([
  "/",
  "/pos",
  "/templates",
  "/calculator",
  "/compare",
  "/why-us",
  "/about",
  "/switch",
  "/employee",
  "/midland-odessa-payroll",
  "/restaurant-retail-payroll-pos",
  "/texas-small-business-payroll",
  "/contractor-1099-payroll",
  "/oilfield-field-service-payroll",
  "/salon-barbershop-auto-shop-payroll",
  "/demo",
  "/trust",
  "/status",
  "/signin",
  "/signup",
  "/verify",
  "/forgot-password",
  "/reset-password",
  "/privacy",
  "/terms",
  "/dpa",
  "/ach-authorization",
  "/safeguards",
  "/accessibility",
  "/whats-new",
]);

const PUBLIC_PREFIXES = ["/templates/", "/onboarding/", "/careers/", "/apply/", "/dpa", "/ach-authorization", "/safeguards"];

const KNOWN_EXACT = new Set([
  ...PUBLIC_EXACT,
  "/admin",
  "/audit",
  "/benefits",
  "/billing",
  "/clients",
  "/partner",
  "/migration",
  "/kiosk",
  "/contractors/international",
  "/clock",
  "/company",
  "/compliance",
  "/corrective-actions",
  "/directory",
  "/expenses",
  "/referrals",
  "/hiring",
  "/invites",
  "/maintenance",
  "/my-hr",
  "/notifications",
  "/my-pay",
  "/payroll",
  "/garnishments",
  "/compliance",
  "/policies",
  "/promotions",
  "/pto",
  "/schedule",
  "/security",
  "/stats",
  "/timesheet-analytics",
  "/timesheets",
]);

const KNOWN_PREFIXES = [
  "/admin/",
  "/apply/",
  "/careers/",
  "/directory/",
  "/maintenance/",
  "/onboarding/",
  "/paystubs/",
  "/templates/",
];

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function isKnownAppPath(pathname: string): boolean {
  if (KNOWN_EXACT.has(pathname)) return true;
  return KNOWN_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/** Unknown URLs should render the 404 page instead of hanging on the access check. */
export function canRenderWithoutAccessCheck(pathname: string): boolean {
  return isPublicPath(pathname) || !isKnownAppPath(pathname);
}
