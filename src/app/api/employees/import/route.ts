import { requireManager } from "@/lib/access";
import { employeeCount, readCompanyBilling } from "@/lib/billing";
import { assertBillingAllowsStaff } from "@/lib/billing-guard";
import { businessToday } from "@/lib/dates";
import { sql } from "@/lib/db";
import { parseEmployeeCsv } from "@/lib/employee-csv";
import { asPayFrequency } from "@/lib/pay-schedule";
import { planByTier } from "@/lib/plans";
import { getCompanyProfile, listDepartments, listEmployees } from "@/lib/queries";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await assertBillingAllowsStaff(manager.companyId);

    const body = asRecord(await request.json());
    const csvText = typeof body.csv === "string" ? body.csv : "";
    if (!csvText.trim()) {
      throw new HttpError(400, "Paste or upload a CSV file with employee rows.");
    }

    const company = await getCompanyProfile(manager.companyId);
    const today = businessToday(company.timezone || "America/Chicago");
    const parsed = parseEmployeeCsv(csvText, today);

    if (parsed.rows.length === 0) {
      throw new HttpError(
        400,
        parsed.errors[0]?.message ?? "No valid employee rows were found in the CSV.",
      );
    }

    const billing = await readCompanyBilling(manager.companyId);
    const plan = billing.planTier ? planByTier(billing.planTier) : planByTier("starter");
    const currentCount = await employeeCount(manager.companyId);
    const remainingSlots =
      plan?.employeeLimit == null ? Number.POSITIVE_INFINITY : Math.max(0, plan.employeeLimit - currentCount);

    if (remainingSlots <= 0) {
      throw new HttpError(
        402,
        `${plan?.name ?? "Your plan"} includes up to ${plan?.employeeLimit ?? 0} employees. Upgrade on the Billing page to import more staff.`,
      );
    }

    const departments = await listDepartments(manager.companyId);
    if (departments.length === 0) {
      throw new HttpError(400, "Add at least one department before importing employees.");
    }
    const defaultDeptId = departments[0].id;
    const deptByName = new Map(departments.map((d) => [d.name.trim().toLowerCase(), d.id]));

    const existingEmails = new Set(
      (
        await sql<{ email: string }>(
          "select lower(email) as email from employees where company_id = $1 and email <> ''",
          [manager.companyId],
        )
      ).map((r) => r.email),
    );

    const frequency = asPayFrequency(company.pay_schedule ?? "biweekly");
    const errors = [...parsed.errors];
    let imported = 0;
    let skipped = 0;

    for (const row of parsed.rows) {
      if (imported >= remainingSlots) {
        skipped += 1;
        errors.push({
          rowNumber: row.rowNumber,
          message: `Skipped — reached ${plan?.name ?? "plan"} limit of ${plan?.employeeLimit} employees.`,
        });
        continue;
      }

      const normalizedEmail =
        row.email ||
        `${row.firstName.toLowerCase().replace(/[^a-z0-9]/g, "")}.${row.lastName.toLowerCase().replace(/[^a-z0-9]/g, "")}.${Date.now()}.${row.rowNumber}@staff.blossompayroll.local`;

      if (existingEmails.has(normalizedEmail)) {
        skipped += 1;
        errors.push({
          rowNumber: row.rowNumber,
          message: `Skipped — an employee with email "${normalizedEmail}" already exists.`,
        });
        continue;
      }

      const deptId = row.department ? deptByName.get(row.department.toLowerCase()) ?? defaultDeptId : defaultDeptId;

      await sql(
        `insert into employees (
          company_id, first_name, last_name, role, department_id, pay_rate,
          withholding_rate, pay_frequency, phone, email, hire_date, status, access_level, worker_type
        ) values ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9, $10, 'active', 'staff', $11)`,
        [
          manager.companyId,
          row.firstName,
          row.lastName,
          row.role,
          deptId,
          row.payRate,
          frequency,
          row.phone || "000-000-0000",
          normalizedEmail,
          row.hireDate,
          row.workerType,
        ],
      );
      existingEmails.add(normalizedEmail);
      imported += 1;
    }

    return Response.json(
      {
        imported,
        skipped,
        errors,
        employees: await listEmployees(manager.companyId),
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
