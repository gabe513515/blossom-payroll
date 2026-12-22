import { requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { asRecord, jsonError, optionalString, requiredNumber } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const company = (
      await sql<{
        payday_offset_days: number;
        timezone: string;
        payroll_display_name: string;
        payroll_footer: string;
        tax_state: string;
        require_2fa_payroll: boolean | number;
      }>(
        `select payday_offset_days, timezone, payroll_display_name, payroll_footer, tax_state, require_2fa_payroll
         from companies where id = $1`,
        [manager.companyId],
      )
    )[0];
    const payCodes = await sql("select id, code, name, kind, taxable from company_pay_codes where company_id = $1 order by code", [
      manager.companyId,
    ]);
    const deductions = await sql(
      "select id, code, name, amount, percent, pretax from company_deductions where company_id = $1 order by code",
      [manager.companyId],
    );
    return viewerJson({ company, payCodes, deductions });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    await sql(
      `update companies
       set payday_offset_days = $1, timezone = $2, payroll_display_name = $3, payroll_footer = $4,
           tax_state = $5, require_2fa_payroll = $6
       where id = $7`,
      [
        body.paydayOffsetDays == null ? 5 : Math.round(requiredNumber(body.paydayOffsetDays, "Payday offset")),
        optionalString(body.timezone, "Timezone", 60) || "America/Chicago",
        optionalString(body.payrollDisplayName, "Payroll display name", 80),
        optionalString(body.payrollFooter, "Payroll footer", 400),
        optionalString(body.taxState, "Tax state", 2).toUpperCase(),
        Boolean(body.require2faPayroll),
        manager.companyId,
      ],
    );
    if (typeof body.payCode === "string" && body.payCode.trim()) {
      await sql(
        `insert into company_pay_codes (company_id, code, name, kind, taxable)
         values ($1, $2, $3, $4, $5)
         on conflict (company_id, code) do update set name = excluded.name, kind = excluded.kind, taxable = excluded.taxable`,
        [
          manager.companyId,
          body.payCode.trim().slice(0, 20),
          optionalString(body.payCodeName, "Pay code name", 80) || body.payCode.trim(),
          body.payCodeKind === "deduction" ? "deduction" : "earning",
          body.payCodeTaxable !== false,
        ],
      );
    }
    if (typeof body.deductionCode === "string" && body.deductionCode.trim()) {
      await sql(
        `insert into company_deductions (company_id, code, name, amount, percent, pretax)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (company_id, code) do update set name = excluded.name, amount = excluded.amount, percent = excluded.percent, pretax = excluded.pretax`,
        [
          manager.companyId,
          body.deductionCode.trim().slice(0, 20),
          optionalString(body.deductionName, "Deduction name", 80) || body.deductionCode.trim(),
          body.deductionAmount == null ? 0 : requiredNumber(body.deductionAmount, "Deduction amount"),
          body.deductionPercent == null ? 0 : requiredNumber(body.deductionPercent, "Deduction percent"),
          Boolean(body.deductionPretax),
        ],
      );
    }
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "update",
      entityType: "payroll_settings",
      entityId: manager.companyId,
      newValues: body,
    });
    return viewerJson({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
