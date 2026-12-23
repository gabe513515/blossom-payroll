import { requireManager } from "@/lib/access";
import { maybeRunAutomaticPayroll } from "@/lib/auto-payroll";
import { businessToday, isIsoDate, lastClosedPayPeriod } from "@/lib/dates";
import { asPayFrequency } from "@/lib/pay-schedule";
import { loadPayroll } from "@/lib/payroll-data";
import { getCompanyProfile } from "@/lib/queries";
import { HttpError, jsonError, payFrequency } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await maybeRunAutomaticPayroll(manager.companyId, { sub: manager.sub, email: manager.email }).catch(() => null);
    const company = await getCompanyProfile(manager.companyId);
    const schedule = asPayFrequency(company.pay_schedule);
    const url = new URL(request.url);
    const fallback = lastClosedPayPeriod(businessToday(company.timezone), schedule);
    const start = url.searchParams.get("start") ?? fallback.start;
    const end = url.searchParams.get("end") ?? fallback.end;
    if (!isIsoDate(start) || !isIsoDate(end) || end < start) {
      throw new HttpError(400, "Pay period dates are invalid.");
    }
    const frequencyParam = url.searchParams.get("frequency");
    const frequency = frequencyParam ? payFrequency(frequencyParam) : undefined;
    return Response.json(await loadPayroll(manager.companyId, start, end, frequency));
  } catch (error) {
    return jsonError(error);
  }
}
