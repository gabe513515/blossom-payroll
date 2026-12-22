export const POS_SUBDOMAIN_PASSTHROUGH = [
  "/api/",
  "/signin",
  "/signup",
  "/verify",
  "/billing",
  "/terms",
  "/privacy",
  "/_next/",
  "/forgot-password",
  "/reset-password",
  "/favicon.ico",
  "/manifest.webmanifest",
  "/icon",
  "/apple-touch-icon",
  "/blossom-logo",
  "/og.jpg",
];

export function requestHostname(hostHeader: string | null | undefined): string {
  return (hostHeader ?? "").split(",")[0]?.trim().split(":")[0]?.toLowerCase() ?? "";
}

export function isPosHostname(hostHeader: string | null | undefined): boolean {
  return requestHostname(hostHeader).startsWith("pos.");
}

export function posSubdomainRewritePath(pathname: string): string | null {
  if (pathname === "/" || pathname === "") return "/pos";
  return null;
}

export function posHostKeepsPath(pathname: string): boolean {
  if (pathname === "/pos" || pathname.startsWith("/pos/")) return true;
  return POS_SUBDOMAIN_PASSTHROUGH.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}
