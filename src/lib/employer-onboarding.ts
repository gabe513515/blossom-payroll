import { decryptSecret } from "./crypto-secret";
import { sql } from "./db";

export type EmployerOnboardingState = {
  employeeCount: number;
  hasPaySchedule: boolean;
  hasBankAch: boolean;
  payRunCount: number;
  hasPayoutExport: boolean;
  hasLegalTaxIds?: boolean;
  hasSecurityMfa?: boolean;
};

export type EmployerOnboardingStep = {
  key:
    | "add_employee"
    | "confirm_schedule"
    | "bank_ach"
    | "first_payroll"
    | "export_payout"
    | "legal_tax_ids"
    | "security_mfa";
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
  percent: number;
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
  if (state.hasLegalTaxIds !== undefined) {
    steps.push({
      key: "legal_tax_ids",
      title: "6. Legal entity & tax IDs",
      description: "Verify your LLC legal name, EIN, registered address, and state withholding/SUTA accounts.",
      href: "/compliance",
      cta: "Complete legal pack",
      done: state.hasLegalTaxIds,
    });
  }
  if (state.hasSecurityMfa !== undefined) {
    steps.push({
      key: "security_mfa",
      title: "7. Security & MFA enforcement",
      description: "Enable two-factor authentication for payroll admins and verify active session controls.",
      href: "/security",
      cta: "Review security",
      done: state.hasSecurityMfa,
    });
  }
  const completed = steps.filter((step) => step.done).length;
  const percent = steps.length === 0 ? 100 : Math.round((completed / steps.length) * 100);
  return {
    steps,
    completed,
    total: steps.length,
    percent,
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

export type FirstPayrollSetupKey = "company_ein" | "bank_setup" | "first_employee" | "first_schedule" | "first_payroll";

export type FirstPayrollSetupStep = {
  key: FirstPayrollSetupKey;
  title: string;
  description: string;
  href: string;
  cta: string;
  done: boolean;
};

export type FirstPayrollSetupChecklist = {
  steps: FirstPayrollSetupStep[];
  completed: number;
  total: number;
  percent: number;
  allComplete: boolean;
  nextStep: FirstPayrollSetupStep | null;
};

export type FirstPayrollSetupState = {
  hasCompanyEin: boolean;
  hasBankSetup: boolean;
  employeeCount: number;
  shiftCount: number;
  payRunCount: number;
};

/** Guided first-payroll setup: Company Info & EIN, Bank, First Employee, First Schedule, First Payroll. */
export function buildFirstPayrollSetupChecklist(state: FirstPayrollSetupState): FirstPayrollSetupChecklist {
  const steps: FirstPayrollSetupStep[] = [
    {
      key: "company_ein",
      title: "1. Company info & EIN",
      description: "Add your legal company name and federal EIN so payroll reports and tax filings are correct.",
      href: "/company",
      cta: "Add company info",
      done: Boolean(state.hasCompanyEin),
    },
    {
      key: "bank_setup",
      title: "2. Bank / direct deposit setup",
      description: "Save your company bank name and routing number so Blossom can build your NACHA .ach file.",
      href: "/payroll",
      cta: "Set up bank",
      done: Boolean(state.hasBankSetup),
    },
    {
      key: "first_employee",
      title: "3. Add your first employee",
      description: "Add employees yourself, bulk import a CSV, or send a self-onboarding link so they fill in their own details.",
      href: "/directory",
      cta: "Add employee",
      done: Number(state.employeeCount) > 0,
    },
    {
      key: "first_schedule",
      title: "4. Build your first schedule",
      description: "Schedule shifts for your team so hours and coverage flow into timesheets.",
      href: "/schedule",
      cta: "Build schedule",
      done: Number(state.shiftCount) > 0,
    },
    {
      key: "first_payroll",
      title: "5. Run your first payroll",
      description: "Review hours, finalize the run, then download the .ach file and your payroll reports.",
      href: "/payroll",
      cta: "Run payroll",
      done: Number(state.payRunCount) > 0,
    },
  ];
  const completed = steps.filter((step) => step.done).length;
  return {
    steps,
    completed,
    total: steps.length,
    percent: Math.round((completed / steps.length) * 100),
    allComplete: completed === steps.length,
    nextStep: steps.find((step) => !step.done) ?? null,
  };
}

export async function loadFirstPayrollSetupChecklist(companyId: number): Promise<FirstPayrollSetupChecklist> {
  const [companyRows, empRows, shiftRows, runRows] = await Promise.all([
    sql<{ name: string | null; ein: string | null; ach_bank_routing: string | null }>(
      "select name, ein, ach_bank_routing from companies where id = $1",
      [companyId],
    ),
    sql<{ count: number | string }>(
      "select count(*) as count from employees where company_id = $1 and status not in ('inactive', 'terminated')",
      [companyId],
    ),
    sql<{ count: number | string }>(
      "select count(*) as count from shifts s join employees e on e.id = s.employee_id where e.company_id = $1",
      [companyId],
    ).catch(() => [{ count: 0 }]),
    sql<{ count: number | string }>(
      "select count(*) as count from pay_runs where company_id = $1 and status <> 'voided'",
      [companyId],
    ).catch(() => [{ count: 0 }]),
  ]);
  const company = companyRows[0];
  const ein = decryptSecret(company?.ein ?? "").trim();
  return buildFirstPayrollSetupChecklist({
    hasCompanyEin: Boolean(company?.name?.trim()) && ein.length > 0,
    hasBankSetup: Boolean(decryptSecret(company?.ach_bank_routing ?? "").trim()),
    employeeCount: Number(empRows[0]?.count ?? 0),
    shiftCount: Number(shiftRows[0]?.count ?? 0),
    payRunCount: Number(runRows[0]?.count ?? 0),
  });
}
