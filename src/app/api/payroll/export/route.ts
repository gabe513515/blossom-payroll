import { requireManager } from "@/lib/access";
import { csvCell } from "@/lib/csv";
import { requireStepUp } from "@/lib/step-up";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { isIsoDate } from "@/lib/dates";
import { loadPayroll } from "@/lib/payroll-data";
import { contractor1099SummaryCsv, w2ReadinessChecklist, yearEndSummaryCsv } from "@/lib/year-end";
import { HttpError, jsonError, payFrequency } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    if (!(await rateLimit(clientKey(request, "payroll-export"), 30, 15 * 60 * 1000))) {
      throw new HttpError(429, "Too many payroll exports. Try again later.");
    }
    const url = new URL(request.url);
    const year = url.searchParams.get("year");
    if (year) {
      if (!/^\d{4}$/.test(year)) throw new HttpError(400, "Year is invalid.");
      if (url.searchParams.get("type") === "1099") {
        return new Response(await contractor1099SummaryCsv(manager.companyId, Number(year)), {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="1099-nec-${year}.csv"`,
            "cache-control": "no-store",
          },
        });
      }
      if (url.searchParams.get("checklist") === "1") {
        const rows = await w2ReadinessChecklist(manager.companyId);
        const header = ["Employee", "Missing address", "Missing SSN", "Missing W-4", "Missing direct deposit"];
        const csv = [
          header.join(","),
          ...rows.map((row) =>
            [
              row.employeeName,
              row.missingAddress ? "yes" : "no",
              row.missingSsn ? "yes" : "no",
              row.missingW4 ? "yes" : "no",
              row.missingDirectDeposit ? "yes" : "no",
            ]
              .map(csvCell)
              .join(","),
          ),
        ].join("\n");
        return new Response(csv, {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="w2-readiness-${year}.csv"`,
            "cache-control": "no-store",
          },
        });
      }
      return new Response(await yearEndSummaryCsv(manager.companyId, year), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="year-end-${year}.csv"`,
          "cache-control": "no-store",
        },
      });
    }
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
      "Pay date",
      "Period start",
      "Period end",
      "Regular hours",
      "Overtime hours",
      "Pay rate",
      "Regular pay",
      "Overtime pay",
      "Tips",
      "Gross pay",
      "Federal",
      "State",
      "Social Security",
      "Medicare",
      "401k employee",
      "401k employer",
      "Other deductions",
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
          payroll.payday,
          start,
          end,
          stub.regularHours,
          stub.overtimeHours,
          stub.payRate.toFixed(2),
          stub.regularPay.toFixed(2),
          stub.overtimePay.toFixed(2),
          stub.tips.toFixed(2),
          stub.grossPay.toFixed(2),
          (stub.federalWithholding ?? 0).toFixed(2),
          (stub.stateWithholding ?? 0).toFixed(2),
          (stub.socialSecurity ?? 0).toFixed(2),
          (stub.medicare ?? 0).toFixed(2),
          stub.retirementEmployee.toFixed(2),
          stub.retirementEmployer.toFixed(2),
          (stub.otherDeductions ?? 0).toFixed(2),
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
