import { decryptSecret } from "./crypto-secret";
import { sql } from "./db";

export type EmployerOnboardingState = {
  employeeCount: number;
  hasPaySchedule: boolean;
  hasBankAch: boolean;
  payRunCount: number;
  hasPayoutExport: boolean;
};

export type EmployerOnboardingStep = {
  key: "add_employee" | "confirm_schedule" | "bank_ach" | "first_payroll" | "export_payout";
  title: string;
  description: string;
  href: string;
  cta: string;
  done: boolean;
};

export type EmployerOnboardingChecklist = {
  steps: EmployerOnboardingStep[];
  completed: number;
  total: number;
  allComplete: boolean;
};

export function buildEmployerOnboardingChecklist(state: EmployerOnboardingState): EmployerOnboardingChecklist {
  const steps: EmployerOnboardingStep[] = [
    {
      key: "confirm_schedule",
      title: "1. Company and tax settings",
      description: "Confirm your pay schedule (weekly, biweekly, semimonthly, or monthly), payday offset, tax state, and Texas SUTA rate.",
      href: "/company",
      cta: "Review settings",
      done: state.hasPaySchedule,
    },
    {
      key: "add_employee",
      title: "2. Import or add your team",
      description: "Add employees one at a time, or upload a CSV of your team from your previous payroll provider.",
      href: "/directory",
      cta: "Add team",
      done: state.employeeCount > 0,
    },
    {
      key: "bank_ach",
      title: "3. Verify bank or check method",
      description: "Save your company EIN, bank name, and 9-digit routing number for NACHA .ach files, or plan to print voucher checks.",
      href: "/payroll",
      cta: "Set up payouts",
      done: state.hasBankAch,
    },
    {
      key: "first_payroll",
      title: "4. Run your first payroll",
      description: "Preview hours, withholding, and net pay, finalize the run, then download the .ach file or printable checks.",
      href: "/payroll",
      cta: "Run payroll",
      done: state.payRunCount > 0,
    },
    {
      key: "export_payout",
      title: "5. Send pay and save reports",
      description: "Upload the .ach file to your bank, mark the run paid, then download the CPA export bundle for your records.",
      href: "/payroll",
      cta: "Open payroll",
      done: state.hasPayoutExport,
    },
  ];
  const completed = steps.filter((step) => step.done).length;
  return {
    steps,
    completed,
    total: steps.length,
    allComplete: completed === steps.length,
  };
}

export async function loadEmployerOnboardingChecklist(companyId: number): Promise<EmployerOnboardingChecklist> {
  const [empRows, companyRows, runRows, exportRows] = await Promise.all([
    sql<{ count: number | string }>(
      "select count(*) as count from employees where company_id = $1 and status not in ('inactive', 'terminated')",
      [companyId],
    ),
    sql<{ pay_schedule: string | null; ein: string | null; ach_bank_routing: string | null }>(
      "select pay_schedule, ein, ach_bank_routing from companies where id = $1",
      [companyId],
    ),
    sql<{ total: number | string; paid: number | string }>(
      "select count(*) as total, count(*) filter (where status = 'paid') as paid from pay_runs where company_id = $1",
      [companyId],
    ),
    sql<{ count: number | string }>(
      "select count(*) as count from audit_log where company_id = $1 and action in ('payroll.nacha', 'payroll.checks', 'payroll.export', 'payroll.paid')",
      [companyId],
    ).catch(() => [{ count: 0 }]),
  ]);

  const company = companyRows[0];
  const employeeCount = Number(empRows[0]?.count ?? 0);
  const payRunCount = Number(runRows[0]?.total ?? 0);
  const paidRunCount = Number(runRows[0]?.paid ?? 0);
  const exportCount = Number(exportRows[0]?.count ?? 0);

  return buildEmployerOnboardingChecklist({
    employeeCount,
    hasPaySchedule: Boolean(company?.pay_schedule?.trim()),
    hasBankAch: Boolean(decryptSecret(company?.ach_bank_routing ?? "").trim() && decryptSecret(company?.ein ?? "").trim()),
    payRunCount,
    hasPayoutExport: paidRunCount > 0 || exportCount > 0,
  });
}
