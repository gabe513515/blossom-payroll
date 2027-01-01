import { requireManager, viewerJson } from "@/lib/access";
import { businessToday, isIsoDate } from "@/lib/dates";
import { getCompanyProfile } from "@/lib/queries";
import { dispatchTaxReminders, getCompanyTaxCalendarData, isResendConfigured } from "@/lib/tax-reminders";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const company = await getCompanyProfile(manager.companyId);
    const url = new URL(request.url);
    const todayParam = url.searchParams.get("today")?.trim() ?? "";
    const today = isIsoDate(todayParam) ? todayParam : businessToday(company.timezone);
    const data = await getCompanyTaxCalendarData(manager.companyId, today, 180);
    if (!data) return viewerJson({ deadlines: [], recentSent: [], resendConfigured: isResendConfigured() });
    return viewerJson({
      today,
      taxState: data.company.tax_state || "TX",
      depositSchedule: data.depositSchedule,
      resendConfigured: isResendConfigured(),
      deadlines: data.deadlines.map((d) => ({
        ...d,
        reminderSent: data.sentKeys.has(d.key),
      })),
      recentSent: data.recentSent,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const company = await getCompanyProfile(manager.companyId);
    const body = (await request.json().catch(() => ({}))) as { today?: string; leadDays?: number };
    const today = typeof body.today === "string" && isIsoDate(body.today) ? body.today : businessToday(company.timezone);
    const leadDays = typeof body.leadDays === "number" && Number.isFinite(body.leadDays) ? Math.max(0, Math.min(30, body.leadDays)) : 3;
    const result = await dispatchTaxReminders({
      today,
      companyId: manager.companyId,
      leadDays,
    });
    return viewerJson(result);
  } catch (error) {
    return jsonError(error);
  }
}
