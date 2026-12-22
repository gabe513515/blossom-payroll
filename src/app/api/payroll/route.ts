import { requireManager } from "@/lib/access";
import { businessToday, addDays, isIsoDate, payPeriodFor } from "@/lib/dates";
import { loadPayroll } from "@/lib/payroll-data";
import { HttpError, jsonError, payFrequency } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const url = new URL(request.url);
    const fallback = payPeriodFor(addDays(businessToday(), -14));
    const start = url.searchParams.get("start") ?? fallback.start;
    const end = url.searchParams.get("end") ?? fallback.end;
    if (!isIsoDate(start) || !isIsoDate(end) || end < start) {
      throw new HttpError(400, "Pay period dates are invalid.");
    }
    const frequency = payFrequency(url.searchParams.get("frequency") ?? (start === end ? "daily" : "biweekly"));
    return Response.json(await loadPayroll(manager.companyId, start, end, frequency));
  } catch (error) {
    return jsonError(error);
  }
}
