import { requireManager } from "@/lib/access";
import { csvCell } from "@/lib/csv";
import { isIsoDate } from "@/lib/dates";
import { loadPayroll } from "@/lib/payroll-data";
import { HttpError, jsonError, payFrequency } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const url = new URL(request.url);
    const start = url.searchParams.get("start") ?? "";
    const end = url.searchParams.get("end") ?? "";
    if (!isIsoDate(start) || !isIsoDate(end) || end < start) {
      throw new HttpError(400, "Pay period dates are invalid.");
    }
    const frequencyParam = url.searchParams.get("frequency");
    const frequency = frequencyParam ? payFrequency(frequencyParam) : undefined;
    const payroll = await loadPayroll(manager.companyId, start, end, frequency);
    const header = [
      "Employee",
      "Department",
      "Role",
      "Regular hours",
      "Overtime hours",
      "Pay rate",
      "Regular pay",
      "Overtime pay",
      "Tips",
      "Gross pay",
      "401k employee",
      "401k employer",
      "Withholding",
      "Net pay",
    ];
    const lines = [
      header.join(","),
      ...payroll.stubs.map((stub) =>
        [
          stub.employeeName,
          stub.departmentName,
          stub.role,
          stub.regularHours,
          stub.overtimeHours,
          stub.payRate.toFixed(2),
          stub.regularPay.toFixed(2),
          stub.overtimePay.toFixed(2),
          stub.tips.toFixed(2),
          stub.grossPay.toFixed(2),
          stub.retirementEmployee.toFixed(2),
          stub.retirementEmployer.toFixed(2),
          stub.withholding.toFixed(2),
          stub.netPay.toFixed(2),
        ]
          .map(csvCell)
          .join(","),
      ),
    ];
    return new Response(lines.join("\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="payroll-${start}-to-${end}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
