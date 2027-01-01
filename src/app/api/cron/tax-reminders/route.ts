import { timingSafeEqual } from "node:crypto";
import { businessToday, isIsoDate } from "@/lib/dates";
import { dispatchTaxReminders } from "@/lib/tax-reminders";
import { jsonError } from "@/lib/validate";
import { withReminderDispatchLock } from "@/lib/reminder-dispatch-lock";

export const dynamic = "force-dynamic";

function hasCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const header = request.headers.get("x-cron-secret")?.trim() ?? "";
  const provided = bearer || header;
  if (!provided) return false;
  const expectedBuf = Buffer.from(secret, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export async function POST(request: Request) {
  try {
    if (!hasCronSecret(request)) {
      return Response.json(
        { error: "Unauthorized. Provide a valid CRON_SECRET." },
        { status: 401, headers: { "cache-control": "private, no-store" } },
      );
    }

    const url = new URL(request.url);
    const todayParam = url.searchParams.get("today")?.trim() ?? "";
    const today = isIsoDate(todayParam) ? todayParam : businessToday();
    const dryRun = url.searchParams.get("dryRun") === "1";
    const leadDaysParam = url.searchParams.get("leadDays");
    const leadDays = leadDaysParam != null && /^\d{1,2}$/.test(leadDaysParam) ? Number(leadDaysParam) : 3;

    const result = await withReminderDispatchLock("tax", () =>
      dispatchTaxReminders({
        today,
        leadDays,
        dryRun,
      }),
    );
    return Response.json(result, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return jsonError(error);
  }
}
