import { requireManager } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { employeeCount, readCompanyBilling } from "@/lib/billing";
import { assertBillingAllowsStaff } from "@/lib/billing-guard";
import {
  MIGRATION_PRESETS,
  parseMigrationCsv,
  type MigrationProviderFormat,
} from "@/lib/csv-migration";
import { businessToday } from "@/lib/dates";
import { sql } from "@/lib/db";
import { asPayFrequency } from "@/lib/pay-schedule";
import { planByTier } from "@/lib/plans";
import { getCompanyProfile, listDepartments } from "@/lib/queries";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const ALLOWED_FORMATS = new Set<MigrationProviderFormat>([
  "auto",
  "enterprise_workforce",
  "cloud_smb",
  "accounting_payroll",
  "legacy_bureau",
  "generic",
]);

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    return Response.json({ presets: MIGRATION_PRESETS });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;

    const body = asRecord(await request.json());
    const mode = body.mode === "commit" ? "commit" : "preview";
    const csvText = typeof body.csv === "string" ? body.csv : "";
    if (!csvText.trim()) {
      throw new HttpError(400, "Upload or paste a CSV file to migrate.");
    }
    const rawFormat = typeof body.format === "string" ? (body.format as MigrationProviderFormat) : "auto";
    const format: MigrationProviderFormat = ALLOWED_FORMATS.has(rawFormat) ? rawFormat : "auto";

    const company = await getCompanyProfile(manager.companyId);
    const today = businessToday(company.timezone || "America/Chicago");
    const taxYear = Number(today.slice(0, 4)) || new Date().getUTCFullYear();

    const existingEmails = (
      await sql<{ email: string }>(
        "select lower(email) as email from employees where company_id = $1 and email <> ''",
        [manager.companyId],
      )
    ).map((r) => r.email);

    const parsed = parseMigrationCsv(csvText, {
      defaultHireDate: today,
      format,
      existingEmails,
    });

    if (mode === "preview") {
      return Response.json({
        mode: "preview",
        ...parsed,
      });
    }

    await assertBillingAllowsStaff(manager.companyId);
    if (parsed.rows.length === 0) {
      throw new HttpError(
        400,
        parsed.errors[0]?.message ?? "No new valid employee rows are ready to import.",
      );
    }

    const billing = await readCompanyBilling(manager.companyId);
    const plan = billing.planTier ? planByTier(billing.planTier) : planByTier("starter");
    const currentCount = await employeeCount(manager.companyId);
    const remainingSlots =
      plan?.employeeLimit == null
        ? Number.POSITIVE_INFINITY
        : Math.max(0, plan.employeeLimit - currentCount);

    if (remainingSlots <= 0) {
      throw new HttpError(
        402,
        `${plan?.name ?? "Your plan"} includes up to ${plan?.employeeLimit ?? 0} employees. Upgrade on Billing to import more staff.`,
      );
    }

    const departments = await listDepartments(manager.companyId);
    if (departments.length === 0) {
      throw new HttpError(400, "Add at least one department before importing employees.");
    }
    const defaultDeptId = departments[0].id;
    const deptByName = new Map(departments.map((d) => [d.name.trim().toLowerCase(), d.id]));
    const frequency = asPayFrequency(company.pay_schedule ?? "biweekly");

    let imported = 0;
    let skippedCapacity = 0;
    let importedYtdGross = 0;
    const commitErrors = [...parsed.errors];

    for (const row of parsed.rows) {
      if (imported >= remainingSlots) {
        skippedCapacity += 1;
        commitErrors.push({
          rowNumber: row.rowNumber,
          message: `Skipped: reached ${plan?.name ?? "plan"} limit of ${plan?.employeeLimit} employees.`,
        });
        continue;
      }

      const normalizedEmail =
        row.email ||
        `${row.firstName.toLowerCase().replace(/[^a-z0-9]/g, "")}.${row.lastName.toLowerCase().replace(/[^a-z0-9]/g, "")}.${Date.now()}.${row.rowNumber}@staff.blossompayroll.local`;

      const deptId = row.department
        ? deptByName.get(row.department.toLowerCase()) ?? defaultDeptId
        : defaultDeptId;

      const hasYtd = row.ytdGross > 0 || row.ytdFederalTax > 0 || row.ytdStateTax > 0;
      const ssWages = Math.min(row.ytdGross, 176100);
      const futaWages = Math.min(row.ytdGross, 7000);

      await sql(
        `insert into employees (
           company_id, first_name, last_name, role, department_id, pay_rate,
           withholding_rate, pay_frequency, phone, email, hire_date, status, access_level, worker_type,
           prior_ytd_year, prior_ytd_gross, prior_ytd_ss_wages, prior_ytd_futa_wages,
           prior_ytd_fed_withholding, prior_ytd_state_withholding
         ) values (
           $1, $2, $3, $4, $5, $6,
           0, $7, $8, $9, $10, 'active', 'staff', $11,
           $12, $13, $14, $15, $16, $17
         )`,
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
          hasYtd ? taxYear : null,
          row.ytdGross,
          hasYtd ? ssWages : 0,
          hasYtd ? futaWages : 0,
          row.ytdFederalTax,
          row.ytdStateTax,
        ],
      );

      imported += 1;
      importedYtdGross = Math.round((importedYtdGross + row.ytdGross) * 100) / 100;
    }

    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "migration.csv_imported",
      entityType: "company",
      entityId: manager.companyId,
      newValues: {
        detectedFormat: parsed.detectedFormat,
        imported,
        duplicatesSkipped: parsed.duplicates.length,
        skippedCapacity,
        importedYtdGross,
      },
    });

    return Response.json(
      {
        mode: "commit",
        detectedFormat: parsed.detectedFormat,
        imported,
        duplicatesSkipped: parsed.duplicates.length,
        skippedCapacity,
        importedYtdGross,
        errors: commitErrors,
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
