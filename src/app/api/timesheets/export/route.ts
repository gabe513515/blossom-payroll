import { requireManager } from "@/lib/access";
import { csvCell } from "@/lib/csv";
import { businessToday, isIsoDate, payPeriodFor } from "@/lib/dates";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile, listTimesheets } from "@/lib/queries";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const { clientKey, rateLimit } = await import("@/lib/rate-limit");
    if (!(await rateLimit(clientKey(request, "timesheet-export"), 40, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many timesheet exports. Try again later.");
    }
    const url = new URL(request.url);
    const company = await getCompanyProfile(manager.companyId);
    const fallback = payPeriodFor(businessToday(), asPayFrequency(company.pay_schedule));
    const start = url.searchParams.get("start") ?? fallback.start;
    const end = url.searchParams.get("end") ?? fallback.end;
    if (!isIsoDate(start) || !isIsoDate(end) || end < start) {
      throw new HttpError(400, "Pay period dates are invalid.");
    }
    const rows = await listTimesheets(manager.companyId, start, end);
    const header = [
      "Employee",
      "Department",
      "Role",
      "Date",
      "Clock in",
      "Clock out",
      "Break minutes",
      "Paid hours",
      "Pay rate",
      "Labor cost",
      "Status",
      "Manager note",
    ];
    const lines = [
      header.join(","),
      ...rows.map((row) =>
        [
          row.employeeName,
          row.departmentName,
          row.role,
          row.workDate,
          row.clockIn,
          row.clockOut,
          row.breakMinutes,
          row.paidHours,
          row.payRate.toFixed(2),
          row.laborCost.toFixed(2),
          row.status,
          row.managerNote,
        ]
          .map(csvCell)
          .join(","),
      ),
    ];
    return new Response(lines.join("\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="timesheets-${start}-to-${end}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
