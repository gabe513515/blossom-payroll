import { hidePay, requireCompany, runsPayroll, seesTeam, viewerJson } from "@/lib/access";
import { DEMO_TODAY, isIsoDate, payPeriodFor } from "@/lib/dates";
import { listTimesheets } from "@/lib/queries";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const fallback = payPeriodFor(DEMO_TODAY);
    const start = url.searchParams.get("start") ?? fallback.start;
    const end = url.searchParams.get("end") ?? fallback.end;
    if (!isIsoDate(start) || !isIsoDate(end) || end < start) {
      throw new HttpError(400, "Pay period dates are invalid.");
    }
    const timesheets = await listTimesheets(viewer.companyId, start, end);
    const visible = seesTeam(viewer.role)
      ? timesheets
      : timesheets.filter((row) => row.employeeId === viewer.employeeId);
    return viewerJson({
      start,
      end,
      timesheets: runsPayroll(viewer.role)
        ? visible
        : visible.map((row) => (viewer.role === "manager" ? { ...hidePay(row), tips: 0 } : hidePay(row))),
    });
  } catch (error) {
    return jsonError(error);
  }
}
