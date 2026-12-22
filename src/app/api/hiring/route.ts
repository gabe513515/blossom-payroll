import { requireHiring, runsPayroll, viewerJson } from "@/lib/access";
import { ensureCareersSlug } from "@/lib/careers";
import { listOnboardingRecords, listOffers } from "@/lib/offers";
import { onboardingProgressForCompany } from "@/lib/onboarding-progress";
import { listCandidates, listOnboarding, listOpenings } from "@/lib/people";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile, listDepartments } from "@/lib/queries";
import { listJobRoles } from "@/lib/roles";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const [openings, candidates, onboarding, departments, roles, offers, records, company, progress] = await Promise.all([
      listOpenings(manager.companyId),
      listCandidates(manager.companyId),
      listOnboarding(manager.companyId),
      listDepartments(manager.companyId),
      listJobRoles(manager.companyId),
      listOffers(manager.companyId),
      listOnboardingRecords(manager.companyId),
      getCompanyProfile(manager.companyId),
      onboardingProgressForCompany(manager.companyId),
    ]);
    const hidePay = !runsPayroll(manager.role);
    const careersSlug = await ensureCareersSlug(manager.companyId, company.name);
    return viewerJson({
      careersSlug,
      careersPath: `/careers/${careersSlug}`,
      openings,
      candidates,
      onboarding,
      departments,
      roles: hidePay ? roles.map((role) => ({ ...role, defaultPayRate: 0 })) : roles,
      offers: hidePay ? offers.map((offer) => ({ ...offer, payRate: 0 })) : offers,
      records: hidePay
        ? records.map((record) => ({ ...record, payRate: 0, bankAccountLast4: "", bankRoutingLast4: "" }))
        : records,
      paySchedule: asPayFrequency(company.pay_schedule),
      progress,
    });
  } catch (error) {
    return jsonError(error);
  }
}
