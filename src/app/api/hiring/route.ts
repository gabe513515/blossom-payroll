import { requireHiring, runsPayroll, viewerJson } from "@/lib/access";
import { listOnboardingRecords, listOffers } from "@/lib/offers";
import { listCandidates, listOnboarding, listOpenings } from "@/lib/people";
import { listDepartments } from "@/lib/queries";
import { listJobRoles } from "@/lib/roles";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const [openings, candidates, onboarding, departments, roles, offers, records] = await Promise.all([
      listOpenings(manager.companyId),
      listCandidates(manager.companyId),
      listOnboarding(manager.companyId),
      listDepartments(manager.companyId),
      listJobRoles(manager.companyId),
      listOffers(manager.companyId),
      listOnboardingRecords(manager.companyId),
    ]);
    const hidePay = !runsPayroll(manager.role);
    return viewerJson({
      openings,
      candidates,
      onboarding,
      departments,
      roles: hidePay ? roles.map((role) => ({ ...role, defaultPayRate: 0 })) : roles,
      offers: hidePay ? offers.map((offer) => ({ ...offer, payRate: 0 })) : offers,
      records: hidePay
        ? records.map((record) => ({ ...record, payRate: 0, bankAccountLast4: "", bankRoutingLast4: "" }))
        : records,
    });
  } catch (error) {
    return jsonError(error);
  }
}
