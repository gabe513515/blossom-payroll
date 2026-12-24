import { mailConfigured, sendMail } from "./mail";
import { superAdminEmails } from "./super-admin";

const ALERT_WINDOW_MS = 10 * 60 * 1000; // Rate-limit duplicate alerts to once per 10 minutes per route/code
const lastSentByKey = new Map<string, number>();

export type ProductionErrorContext = {
  route: string;
  method?: string;
  status?: number;
  message: string;
  companyId?: number | null;
};

function sanitizeMessage(raw: string): string {
  return raw
    .replace(/sk_(live|test)_[a-zA-Z0-9]+/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/postgres(ql)?:\/\/[^\s]+/gi, "[REDACTED_DB_URL]")
    .slice(0, 400);
}

export function resetErrorAlertStateForTests() {
  lastSentByKey.clear();
}

export async function reportProductionError(
  context: ProductionErrorContext,
  options?: { nowMs?: number; skipEmail?: boolean },
): Promise<{ logged: true; alerted: boolean }> {
  const nowMs = options?.nowMs ?? Date.now();
  const safeMessage = sanitizeMessage(context.message || "Unexpected server error");
  const status = context.status ?? 500;

  console.error(
    JSON.stringify({
      level: "error",
      event: "production_error",
      timestamp: new Date(nowMs).toISOString(),
      route: context.route,
      method: context.method ?? "UNKNOWN",
      status,
      companyId: context.companyId ?? null,
      message: safeMessage,
    }),
  );

  if (options?.skipEmail || status < 500) {
    return { logged: true, alerted: false };
  }

  const dedupeKey = `${context.route}:${status}`;
  const lastSent = lastSentByKey.get(dedupeKey) ?? 0;
  if (nowMs - lastSent < ALERT_WINDOW_MS) {
    return { logged: true, alerted: false };
  }

  const recipients = superAdminEmails();
  if (!mailConfigured() || recipients.length === 0) {
    return { logged: true, alerted: false };
  }

  lastSentByKey.set(dedupeKey, nowMs);
  try {
    await sendMail({
      to: recipients[0],
      subject: `[Blossom Payroll 500] ${context.route}`,
      text: [
        `Route: ${context.method ?? "UNKNOWN"} ${context.route}`,
        `Status: ${status}`,
        `Company ID: ${context.companyId ?? "none"}`,
        `Time: ${new Date(nowMs).toISOString()}`,
        `Message: ${safeMessage}`,
      ].join("\n"),
    });
    return { logged: true, alerted: true };
  } catch {
    return { logged: true, alerted: false };
  }
}
