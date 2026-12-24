import { requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { readAutoPayrollStatus, saveAutoPayrollSettings } from "@/lib/auto-payroll";
import { asPayFrequency } from "@/lib/pay-schedule";
import { asRecord, HttpError, jsonError, optionalString, payFrequency, requiredNumber } from "@/lib/validate";
import { normalizeSutaRate } from "@/lib/suta";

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
        pay_schedule: string;
      }>(
        `select payday_offset_days, timezone, payroll_display_name, payroll_footer, tax_state, require_2fa_payroll, pay_schedule, suta_rate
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
    const auto = await readAutoPayrollStatus(manager.companyId);
    return viewerJson({ company: { ...company, paySchedule: asPayFrequency(company?.pay_schedule) }, payCodes, deductions, autoPayroll: auto });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const existing = (
      await sql<{
        payday_offset_days: number;
        timezone: string;
        payroll_display_name: string;
        payroll_footer: string;
        tax_state: string;
        require_2fa_payroll: boolean | number;
        suta_rate: string | number | null;
      }>(
        `select payday_offset_days, timezone, payroll_display_name, payroll_footer, tax_state, require_2fa_payroll, suta_rate
         from companies where id = $1`,
        [manager.companyId],
      )
    )[0];
    const touchesCoreSettings =
      body.paydayOffsetDays != null ||
      body.timezone != null ||
      body.payrollDisplayName != null ||
      body.payrollFooter != null ||
      body.taxState != null ||
      body.sutaRate != null ||
      body.require2faPayroll != null;
    let sutaRate = normalizeSutaRate(existing?.suta_rate ?? 2.7);
    if (body.sutaRate != null && body.sutaRate !== "") {
      const parsed = Number(body.sutaRate);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10) {
        throw new HttpError(400, "Texas SUTA rate must be a percentage between 0 and 10.");
      }
      sutaRate = normalizeSutaRate(parsed);
    }
    if (touchesCoreSettings) {
      await sql(
        `update companies
         set payday_offset_days = $1, timezone = $2, payroll_display_name = $3, payroll_footer = $4,
             tax_state = $5, require_2fa_payroll = $6, suta_rate = $8
         where id = $7`,
        [
          body.paydayOffsetDays == null ? Number(existing?.payday_offset_days ?? 5) : Math.round(requiredNumber(body.paydayOffsetDays, "Payday offset")),
          body.timezone == null ? existing?.timezone || "America/Chicago" : optionalString(body.timezone, "Timezone", 60) || "America/Chicago",
          body.payrollDisplayName == null ? existing?.payroll_display_name ?? "" : optionalString(body.payrollDisplayName, "Payroll display name", 80),
          body.payrollFooter == null ? existing?.payroll_footer ?? "" : optionalString(body.payrollFooter, "Payroll footer", 400),
          body.taxState == null ? existing?.tax_state ?? "" : optionalString(body.taxState, "Tax state", 2).toUpperCase(),
          body.require2faPayroll == null ? Boolean(existing?.require_2fa_payroll) : Boolean(body.require2faPayroll),
          manager.companyId,
          sutaRate,
        ],
      );
    }
    if (body.autoPayrollEnabled != null || body.autoPayrollRunDay != null || body.paySchedule != null) {
      await saveAutoPayrollSettings(manager.companyId, {
        enabled: body.autoPayrollEnabled == null ? undefined : Boolean(body.autoPayrollEnabled),
        runDay: body.autoPayrollRunDay == null ? undefined : Number(body.autoPayrollRunDay),
        paySchedule: body.paySchedule == null ? undefined : payFrequency(body.paySchedule),
      });
    }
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
