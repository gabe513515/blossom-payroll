import { requireHiring, runsPayroll, viewerJson } from "@/lib/access";
import { completeI9Section2, getOnboardingRecord, verifyOnboarding } from "@/lib/offers";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Employee");
    const record = await getOnboardingRecord(manager.companyId, id);
    if (!record) throw new HttpError(404, "Employee was not found.");
    if (!runsPayroll(manager.role)) {
      return viewerJson({
        record: { ...record, payRate: 0, bankAccountLast4: "", bankRoutingLast4: "" },
      });
    }
    return viewerJson({ record });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireHiring(request);
    if (manager instanceof Response) return manager;
    const id = requiredId((await context.params).id, "Employee");
    const existing = await getOnboardingRecord(manager.companyId, id);
    if (!existing) throw new HttpError(404, "Employee was not found.");
    const body = asRecord(await request.json());
    if (body.action === "verify_onboarding") {
      const record = await verifyOnboarding(manager.companyId, id, manager.name);
      return viewerJson({ record });
    }
    if (body.action === "verify_i9") {
      const record = await completeI9Section2(manager.companyId, id, body);
      return viewerJson({ record });
    }
    throw new HttpError(400, "Choose onboarding verification or Form I-9 Section 2.");
  } catch (error) {
    return jsonError(error);
  }
}
