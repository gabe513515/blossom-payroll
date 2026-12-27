import type { CompanyViewer } from "./access";
import { runsPayroll } from "./access";
import { businessToday, payPeriodFor } from "./dates";
import { sql } from "./db";
import { asPayFrequency } from "./pay-schedule";
import { employeeRecord } from "./people";
import { getCompanyProfile, getEmployee } from "./queries";
import { HttpError } from "./validate";

function num(value: string | number | null | undefined): number {
  if (value == null || value === "") return 0;
  return typeof value === "number" ? value : Number(value);
}

export function canViewEmployeePay(viewer: CompanyViewer, employeeId: number): boolean {
  return runsPayroll(viewer.role) || viewer.employeeId === employeeId;
}

export async function loadPayBreakdown(viewer: CompanyViewer, employeeId: number) {
  if (!canViewEmployeePay(viewer, employeeId)) {
    throw new HttpError(403, "Pay details stay with the employee and the company admin.");
  }
  const employee = await getEmployee(viewer.companyId, employeeId);
  if (!employee) throw new HttpError(404, "Employee was not found.");
  const company = await getCompanyProfile(viewer.companyId);
  const record = await employeeRecord(viewer.companyId, employeeId, viewer.companyName);
  if (!record) throw new HttpError(404, "Employee was not found.");

  const stubs = await sql<{
    run_id: number;
    period_start: string;
    period_end: string;
    status: string;
    regular_hours: string | number;
    overtime_hours: string | number;
    gross_pay: string | number;
    tips: string | number;
    withholding: string | number;
    federal_withholding: string | number;
    state_withholding: string | number;
    social_security: string | number;
    medicare: string | number;
    additional_medicare: string | number | null;
    other_deductions: string | number;
    retirement_employee: string | number;
    retirement_employer: string | number;
    net_pay: string | number;
  }>(
    `select r.id as run_id, r.period_start::text as period_start, r.period_end::text as period_end, r.status,
            s.regular_hours, s.overtime_hours, s.gross_pay, s.tips, s.withholding,
            s.federal_withholding, s.state_withholding, s.social_security, s.medicare, s.additional_medicare,
            s.other_deductions, s.retirement_employee, s.retirement_employer, s.net_pay
     from pay_stubs s
     join pay_runs r on r.id = s.pay_run_id
     where s.employee_id = $1 and r.company_id = $2
     order by r.period_start desc`,
    [employeeId, viewer.companyId],
  );

  const mapped = stubs.map((stub) => ({
    runId: stub.run_id,
    start: String(stub.period_start).slice(0, 10),
    end: String(stub.period_end).slice(0, 10),
    status: stub.status,
    regularHours: num(stub.regular_hours),
    overtimeHours: num(stub.overtime_hours),
    grossPay: num(stub.gross_pay),
    tips: num(stub.tips),
    withholding: num(stub.withholding),
    federalWithholding: num(stub.federal_withholding),
    stateWithholding: num(stub.state_withholding),
    socialSecurity: num(stub.social_security),
    medicare: num(stub.medicare) + num(stub.additional_medicare),
    otherDeductions: num(stub.other_deductions),
    retirementEmployee: num(stub.retirement_employee),
    retirementEmployer: num(stub.retirement_employer),
    netPay: num(stub.net_pay),
  }));

  const latest = mapped[0] ?? null;
  const today = businessToday(company.timezone);
  const period = payPeriodFor(today, asPayFrequency(company.pay_schedule));
  const ytdFederal = mapped
    .filter((stub) => stub.start.startsWith(String(record.w2.year)))
    .reduce((sum, stub) => sum + stub.federalWithholding, 0);
  const ytdState = mapped
    .filter((stub) => stub.start.startsWith(String(record.w2.year)))
    .reduce((sum, stub) => sum + stub.stateWithholding, 0);
  const ytdSocialSecurity = mapped
    .filter((stub) => stub.start.startsWith(String(record.w2.year)))
    .reduce((sum, stub) => sum + stub.socialSecurity, 0);
  const ytdMedicare = mapped
    .filter((stub) => stub.start.startsWith(String(record.w2.year)))
    .reduce((sum, stub) => sum + stub.medicare, 0);

  return {
    employee: {
      id: employee.id,
      firstName: employee.firstName,
      lastName: employee.lastName,
      role: employee.role,
      departmentName: employee.departmentName,
      payRate: employee.payRate,
      payFrequency: employee.payFrequency,
      workerType: employee.workerType ?? "w2",
      retirementRate: employee.retirementRate,
      withholdingRate: employee.withholdingRate,
      flatWithholdingOverride: Boolean(employee.flatWithholdingOverride),
      w4FilingStatus: employee.w4FilingStatus ?? "",
      w4ExtraWithholding: employee.w4ExtraWithholding ?? 0,
      hireDate: employee.hireDate,
      taxState: employee.taxState ?? "",
    },
    period,
    latest,
    stubs: mapped.slice(0, 6),
    ytd: {
      year: record.w2.year,
      wages: record.w2.wages,
      withheld: record.w2.withheld,
      tips: record.w2.tips,
      deferrals: record.w2.deferrals,
      employerRetirement: record.w2.employerRetirement,
      federalWithholding: ytdFederal + (employee.priorYtdYear === record.w2.year ? employee.priorYtdFedWithholding ?? 0 : 0),
      stateWithholding: ytdState + (employee.priorYtdYear === record.w2.year ? employee.priorYtdStateWithholding ?? 0 : 0),
      socialSecurity: ytdSocialSecurity,
      medicare: ytdMedicare,
      periods: record.w2.periods,
    },
    benefits: record.benefits.filter((benefit) => benefit.status === "enrolled" || benefit.status === "eligible"),
  };
}
