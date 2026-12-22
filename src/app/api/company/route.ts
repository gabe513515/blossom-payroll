import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { writeAudit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { industryById, industryLabel, parseIndustry } from "@/lib/industries";
import { readAutoPayrollStatus, saveAutoPayrollSettings } from "@/lib/auto-payroll";
import { ensureCareersSlug } from "@/lib/careers";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile } from "@/lib/queries";
import { seedStarterRoles } from "@/lib/roles";
import { asRecord, jsonError, payFrequency, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

function companyPayload(company: Awaited<ReturnType<typeof getCompanyProfile>>) {
  return {
    id: company.id,
    name: company.name,
    industry: industryById(company.industry).id,
    industryLabel: industryLabel(company.industry),
    paySchedule: asPayFrequency(company.pay_schedule),
    timezone: company.timezone,
    paydayOffsetDays: company.payday_offset_days,
    payrollDisplayName: company.payroll_display_name,
    payrollFooter: company.payroll_footer,
    taxState: company.tax_state,
    require2faPayroll: company.require_2fa_payroll,
    shiftSwapEnabled: company.shift_swap_enabled,
    shiftSwapRequiresManager: company.shift_swap_requires_manager,
    careersSlug: "",
    autoPayrollEnabled: false,
    autoPayrollRunDay: 1,
    autoPayrollNextRunOn: null as string | null,
    autoPayrollPausedReason: "",
  };
}

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const company = await getCompanyProfile(viewer.companyId);
    const auto = await readAutoPayrollStatus(viewer.companyId);
    const careersSlug = await ensureCareersSlug(viewer.companyId, company.name);
    return viewerJson({
      company: {
        ...companyPayload(company),
        careersSlug,
        autoPayrollEnabled: auto.enabled,
        autoPayrollRunDay: auto.runDay,
        autoPayrollNextRunOn: auto.nextRunOn,
        autoPayrollPausedReason: auto.pausedReason,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const existing = await getCompanyProfile(manager.companyId);
    const name = body.name == null ? existing.name : requiredString(body.name, "Company name", 80);
    const industry = body.industry == null ? industryById(existing.industry).id : parseIndustry(body.industry);
    const schedule = body.paySchedule == null ? asPayFrequency(existing.pay_schedule) : payFrequency(body.paySchedule);
    await sql("update companies set name = $1, industry = $2, pay_schedule = $3 where id = $4", [
      name,
      industry,
      schedule,
      manager.companyId,
    ]);
    if (schedule !== asPayFrequency(existing.pay_schedule)) {
      await sql("update employees set pay_frequency = $1, updated_at = now() where company_id = $2", [
        schedule,
        manager.companyId,
      ]);
    }
    if (body.autoPayrollEnabled != null || body.autoPayrollRunDay != null) {
      await saveAutoPayrollSettings(manager.companyId, {
        enabled: body.autoPayrollEnabled == null ? undefined : Boolean(body.autoPayrollEnabled),
        runDay: body.autoPayrollRunDay == null ? undefined : Number(body.autoPayrollRunDay),
      });
    }
    await ensureCareersSlug(manager.companyId, name);
    const pruned: string[] = [];
    if (industry !== industryById(existing.industry).id) {
      const previous = industryById(existing.industry);
      if (body.replaceStarterRoles === true || body.pruneStarterRoles === true) {
        const unused = await sql<{ id: number; name: string }>(
          `select r.id, r.name
           from job_roles r
           where r.company_id = $1
             and r.starter_industry = $2
             and not exists (select 1 from employees e where e.role_id = r.id)`,
          [manager.companyId, previous.id],
        );
        for (const role of unused) {
          await sql("delete from job_roles where id = $1 and company_id = $2", [role.id, manager.companyId]);
          pruned.push(role.name);
        }
      }
      await seedStarterRoles(manager.companyId, industry);
    }
    await writeAudit({
      companyId: manager.companyId,
      actorSub: manager.sub,
      actorEmail: manager.email,
      action: "update",
      entityType: "company",
      entityId: manager.companyId,
      oldValues: existing,
      newValues: { name, industry, schedule, pruned },
    });
    const company = await getCompanyProfile(manager.companyId);
    const auto = await readAutoPayrollStatus(manager.companyId);
    const careersSlug = await ensureCareersSlug(manager.companyId, company.name);
    return viewerJson({
      company: {
        ...companyPayload(company),
        careersSlug,
        autoPayrollEnabled: auto.enabled,
        autoPayrollRunDay: auto.runDay,
        autoPayrollNextRunOn: auto.nextRunOn,
        autoPayrollPausedReason: auto.pausedReason,
      },
      prunedStarterRoles: pruned,
    });
  } catch (error) {
    return jsonError(error);
  }
}
