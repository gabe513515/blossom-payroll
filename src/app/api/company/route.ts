import { requireCompany, requireManager, viewerJson } from "@/lib/access";
import { sql } from "@/lib/db";
import { industryById, industryLabel, parseIndustry } from "@/lib/industries";
import { getCompanyProfile } from "@/lib/queries";
import { seedStarterRoles } from "@/lib/roles";
import { asRecord, jsonError, requiredString } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const company = await getCompanyProfile(viewer.companyId);
    return viewerJson({
      company: {
        id: company.id,
        name: company.name,
        industry: industryById(company.industry).id,
        industryLabel: industryLabel(company.industry),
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
    await sql("update companies set name = $1, industry = $2 where id = $3", [name, industry, manager.companyId]);
    if (industry !== industryById(existing.industry).id) {
      await seedStarterRoles(manager.companyId, industry);
    }
    const company = await getCompanyProfile(manager.companyId);
    return viewerJson({
      company: {
        id: company.id,
        name: company.name,
        industry: industryById(company.industry).id,
        industryLabel: industryLabel(company.industry),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
