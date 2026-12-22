import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { industryById, industryLabel, parseIndustry } from "@/lib/industries";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile } from "@/lib/queries";
import { seedStarterRoles } from "@/lib/roles";
import { asRecord, jsonError, payFrequency, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

function companyPayload(company: { id: number; name: string; industry: string; pay_schedule: string }) {
  return {
    id: company.id,
    name: company.name,
    industry: industryById(company.industry).id,
    industryLabel: industryLabel(company.industry),
    paySchedule: asPayFrequency(company.pay_schedule),
  };
}

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const company = await getCompanyProfile(viewer.companyId);
    return viewerJson({ company: companyPayload(company) });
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
    if (industry !== industryById(existing.industry).id) {
      await seedStarterRoles(manager.companyId, industry);
    }
    const company = await getCompanyProfile(manager.companyId);
    return viewerJson({ company: companyPayload(company) });
  } catch (error) {
    return jsonError(error);
  }
}
