import type { CompanyViewer } from "./access";
import { runsPayroll, seesTeam } from "./access";
import { listComplianceAlerts } from "./alerts";
import { businessToday, payPeriodFor } from "./dates";
import { sql } from "./db";
import { readCompanyBilling } from "./billing";
import { loadEmployerOnboardingChecklist, loadFirstPayrollSetupChecklist } from "./employer-onboarding";
import { asPayFrequency } from "./pay-schedule";
import { paydayFor } from "./payroll";
import { previewPayroll } from "./payroll-data";
import { computePayrollReminders } from "./payroll-reminders";
import { ensurePtoBalance } from "./pto";
import { currentPunchState } from "./punches";
import { getCompanyProfile, getEmployee, listShifts, listTimesheets } from "./queries";
import { onboardingProgressForCompany } from "./onboarding-progress";

export async function loadDashboard(viewer: CompanyViewer) {
  const company = await getCompanyProfile(viewer.companyId);
  const frequency = asPayFrequency(company.pay_schedule);
  const today = businessToday(company.timezone);
  const period = payPeriodFor(today, frequency);
  const payday = paydayFor(period.end, frequency, Number(company.payday_offset_days ?? 5));
  const team = seesTeam(viewer.role);
  const payroll = runsPayroll(viewer.role);
  const isOwnerAdmin = viewer.role === "admin";

  if (!team) {
    return loadEmployeeDashboard(viewer, company.name, frequency, period, payday, today);
  }

  const [timesheets, pendingPto, onboarding, alerts, clockedIn, i9Pending, employerOnboarding, firstPayrollSetup] = await Promise.all([
    listTimesheets(viewer.companyId, period.start, period.end),
    sql<{ count: number | string }>(
      "select count(*) as count from pto_requests where company_id = $1 and status = 'pending'",
      [viewer.companyId],
    ),
    onboardingProgressForCompany(viewer.companyId),
    listComplianceAlerts(viewer.companyId),
    listClockedIn(viewer.companyId),
    sql<{ employee_id: number; first_name: string; last_name: string }>(
      `select e.id as employee_id, e.first_name, e.last_name
       from employees e
       join employee_onboarding o on o.employee_id = e.id
       where e.company_id = $1 and e.status not in ('inactive', 'terminated') and o.i9_status = 'section_1_complete'`,
      [viewer.companyId],
    ),
    isOwnerAdmin ? loadEmployerOnboardingChecklist(viewer.companyId).catch(() => null) : Promise.resolve(null),
    isOwnerAdmin ? loadFirstPayrollSetupChecklist(viewer.companyId).catch(() => null) : Promise.resolve(null),
  ]);
  const hours = timesheets.reduce((sum, row) => sum + row.paidHours, 0);
  let gross: number | null = null;
  if (payroll) {
    const preview = await previewPayroll(viewer.companyId, period.start, period.end, frequency).catch(() => null);
    gross = preview ? preview.stubs.reduce((sum, stub) => sum + stub.grossPay, 0) : 0;
  }
  const inProgress = onboarding.filter((row) => row.percent < 100).length;
  const i9Alerts = i9Pending.map((row) => ({
    id: `i9-${row.employee_id}`,
    title: "Verify I-9 (Section 2)",
    detail: `${row.first_name} ${row.last_name} submitted Form I-9 Section 1 and is waiting for manager verification.`,
    href: `/directory/${row.employee_id}`,
  }));
  const payrollReminders = isOwnerAdmin
    ? computePayrollReminders({ today, payday, paySchedule: frequency })
    : null;
  let annualSwitchPrompt: { show: boolean; finalizedPayRuns: number; planTier: string | null } | null = null;
  if (isOwnerAdmin) {
    const [billing, runCountRows] = await Promise.all([
      readCompanyBilling(viewer.companyId).catch(() => null),
      sql<{ count: number | string }>(
        "select count(*) as count from pay_runs where company_id = $1 and status in ('processed', 'paid')",
        [viewer.companyId],
      ).catch(() => []),
    ]);
    const finalizedPayRuns = Number(runCountRows[0]?.count ?? 0);
    if (
      billing &&
      !billing.billingExempt &&
      billing.billingInterval === "month" &&
      (billing.subscriptionStatus === "active" || billing.subscriptionStatus === "trialing") &&
      finalizedPayRuns >= 2
    ) {
      annualSwitchPrompt = { show: true, finalizedPayRuns, planTier: billing.planTier };
    }
  }
  return {
    role: viewer.role,
    payday,
    period,
    hours: Math.round(hours * 100) / 100,
    gross,
    pendingTimesheets: timesheets.filter((row) => row.status === "pending").length,
    pendingPto: Number(pendingPto[0]?.count ?? 0),
    onboardingInProgress: inProgress,
    clockedIn,
    alerts: [...i9Alerts, ...alerts],
    showPay: payroll,
    employerOnboarding,
    firstPayrollSetup,
    payrollReminders,
    annualSwitchPrompt,
  };
}

async function loadEmployeeDashboard(
  viewer: CompanyViewer,
  companyName: string,
  payFrequency: string,
  period: { start: string; end: string },
  payday: string,
  today: string,
) {
  if (viewer.employeeId == null) {
    return { role: viewer.role, payday, period, linked: false };
  }
  const employee = await getEmployee(viewer.companyId, viewer.employeeId);
  const [timesheets, punch, shifts, stubs, pto, ytdRows] = await Promise.all([
    listTimesheets(viewer.companyId, period.start, period.end),
    currentPunchState(viewer.companyId, viewer.employeeId),
    listShifts(viewer.companyId, today, payday),
    sql<{ run_id: number; net_pay: string | number; period_end: string }>(
      `select r.id as run_id, s.net_pay, r.period_end::text as period_end
       from pay_stubs s join pay_runs r on r.id = s.pay_run_id
       where s.employee_id = $1 and r.company_id = $2
       order by r.period_end desc limit 1`,
      [viewer.employeeId, viewer.companyId],
    ),
    ensurePtoBalance(viewer.companyId, viewer.employeeId),
    sql<{ year: string; wages: string | number; withheld: string | number }>(
      `select substr(r.period_end::text, 1, 4) as year,
              coalesce(sum(s.gross_pay), 0) as wages,
              coalesce(sum(s.withholding), 0) as withheld
       from pay_stubs s join pay_runs r on r.id = s.pay_run_id
       where s.employee_id = $1 and r.company_id = $2
       group by substr(r.period_end::text, 1, 4)
       order by year desc limit 1`,
      [viewer.employeeId, viewer.companyId],
    ),
  ]);
  const own = timesheets.filter((row) => row.employeeId === viewer.employeeId);
  const hours = own.reduce((sum, row) => sum + row.paidHours, 0);
  const rate = employee?.payRate ?? 0;
  const nextShift =
    shifts
      .filter((shift) => shift.employeeId === viewer.employeeId && shift.date >= today)
      .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))[0] ?? null;

  return {
    role: viewer.role,
    linked: true,
    payday,
    period,
    hours: Math.round(hours * 100) / 100,
    estimatedEarnings: Math.round(hours * rate * 100) / 100,
    clock: punch,
    nextShift,
    latestStub: stubs[0]
      ? { runId: stubs[0].run_id, netPay: Number(stubs[0].net_pay), periodEnd: String(stubs[0].period_end).slice(0, 10) }
      : null,
    ptoBalance: pto,
    employeeId: viewer.employeeId,
    jobInfo: employee
      ? {
          fullName: `${employee.firstName} ${employee.lastName}`.trim(),
          role: employee.role,
          departmentName: employee.departmentName,
          companyName,
          workerType: employee.workerType ?? "w2",
          payRate: employee.payRate,
          payFrequency: employee.payFrequency || payFrequency,
          hireDate: employee.hireDate,
          email: employee.email,
          phone: employee.phone,
          bankAccountLast4: employee.bankAccountLast4 || "",
          bankAccountType: employee.bankAccountType || "",
        }
      : null,
    w2Summary: ytdRows[0]
      ? {
          year: Number(ytdRows[0].year),
          wages: Number(ytdRows[0].wages),
          withheld: Number(ytdRows[0].withheld),
        }
      : null,
  };
}

async function listClockedIn(companyId: number) {
  const employees = await sql<{ id: number; first_name: string; last_name: string }>(
    "select id, first_name, last_name from employees where company_id = $1 and status = 'active'",
    [companyId],
  );
  const clocked: Array<{ employeeId: number; name: string }> = [];
  for (const employee of employees) {
    const state = await currentPunchState(companyId, employee.id);
    if (state.clockedIn || state.onMeal || state.onBreak) {
      clocked.push({ employeeId: employee.id, name: `${employee.first_name} ${employee.last_name}` });
    }
  }
  return clocked;
}
