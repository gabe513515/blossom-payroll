// In-app origin WAF and canonical host enforcement.
// Closes direct .onrender.com bypasses so every hostname gets edge-grade blocking.

export const CANONICAL_ORIGIN = "https://blossompayroll.com";
export const RENDER_ORIGIN_HOST = "blossom-payroll.onrender.com";

export const BLOCKED_SENSITIVE_PATHS = [
  "/.env",
  "/wp-admin",
  "/.git",
  "/phpmyadmin",
  "/xmlrpc.php",
  "/wp-login.php",
  "/admin.php",
  "/.ds_store",
] as const;

export const BLOCKED_SCANNER_AGENTS = [
  "sqlmap",
  "nikto",
  "nmap",
  "masscan",
  "nuclei",
  "acunetix",
  "dirbuster",
  "gobuster",
  "wpscan",
  "zgrab",
] as const;

const ATTACK_PATTERNS: Array<{ rule: string; test: RegExp }> = [
  { rule: "path_traversal", test: /(\.\.\/|\.\.\\|%2e%2e%2f|%2e%2e%5c|etc\/passwd)/i },
  { rule: "sqli", test: /(union(?:\s|\+|%20)+select|union(?:\s|\+|%20)+all(?:\s|\+|%20)+select)/i },
  { rule: "xss", test: /(<script|%3cscript|%3c%2fscript)/i },
];

export const CANONICAL_REDIRECT_EXEMPT_PREFIXES = [
  "/api/health",
  "/api/webhooks",
  "/api/billing/webhook",
  "/api/payroll/check/webhook",
] as const;

export type WafEvaluation =
  | { action: "allow" }
  | { action: "block"; status: 403; rule: string; reason: string }
  | { action: "redirect"; status: 301; location: string };

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function normalizeHost(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  return rawHost.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
}

export function isCanonicalRedirectExempt(pathname: string): boolean {
  // Secret-protected server-to-server reminders must keep POST and Authorization.
  if (pathname === "/api/cron/tax-reminders" || pathname === "/api/cron/workforce-reminders") return true;
  return CANONICAL_REDIRECT_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function evaluateWafRequest(input: {
  pathname: string;
  search?: string;
  userAgent?: string | null;
  host?: string | null;
  nodeEnv?: string;
}): WafEvaluation {
  const pathname = input.pathname || "/";
  const search = input.search || "";
  const lowerPath = pathname.toLowerCase();
  const decodedPath = safeDecode(pathname).toLowerCase();

  // 1. Sensitive & scanner paths
  for (const blocked of BLOCKED_SENSITIVE_PATHS) {
    if (
      lowerPath === blocked ||
      lowerPath.startsWith(`${blocked}/`) ||
      lowerPath.startsWith(`${blocked}.`) ||
      decodedPath === blocked ||
      decodedPath.startsWith(`${blocked}/`) ||
      decodedPath.includes(`${blocked}/`) ||
      decodedPath.endsWith(blocked)
    ) {
      return {
        action: "block",
        status: 403,
        rule: "sensitive_path",
        reason: `Blocked probe to sensitive path: ${blocked}`,
      };
    }
  }

  // 2. Vulnerability scanner User-Agents
  const ua = (input.userAgent ?? "").toLowerCase();
  if (ua) {
    for (const agent of BLOCKED_SCANNER_AGENTS) {
      if (ua.includes(agent)) {
        return {
          action: "block",
          status: 403,
          rule: "scanner_ua",
          reason: `Blocked scanner User-Agent: ${agent}`,
        };
      }
    }
  }

  // 3. SQLi / XSS / Path-traversal in path or query string
  const combinedRaw = `${pathname}${search}`;
  const combinedDecoded = `${safeDecode(pathname)}${safeDecode(search)}`;
  for (const pattern of ATTACK_PATTERNS) {
    if (pattern.test.test(combinedRaw) || pattern.test.test(combinedDecoded)) {
      return {
        action: "block",
        status: 403,
        rule: pattern.rule,
        reason: `Blocked request matching WAF rule: ${pattern.rule}`,
      };
    }
  }

  // 4. Canonical domain enforcement in production: redirect Render origin to blossompayroll.com
  const env = input.nodeEnv ?? process.env.NODE_ENV;
  const host = normalizeHost(input.host);
  if (env === "production" && host === RENDER_ORIGIN_HOST && !isCanonicalRedirectExempt(pathname)) {
    const location = `${CANONICAL_ORIGIN}${pathname}${search}`;
    return { action: "redirect", status: 301, location };
  }

  return { action: "allow" };
}
