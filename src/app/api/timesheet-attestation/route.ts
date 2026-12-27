import { requireCompany, viewerJson } from "@/lib/access";
import { ATTESTATION_STATEMENT, currentPayPeriod, loadAttestation, submitAttestation } from "@/lib/compliance";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.employeeId == null) throw new HttpError(400, "Link your staff record to attest your timesheet.");
    const period = await currentPayPeriod(viewer.companyId);
    return viewerJson({
      period,
      statement: ATTESTATION_STATEMENT,
      attestation: await loadAttestation(viewer.companyId, viewer.employeeId, period.start, period.end),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    return viewerJson(
      await submitAttestation({
        viewer,
        discrepancy: body.discrepancy === true || body.discrepancy === "true",
        note: body.note,
      }),
    );
  } catch (error) {
    return jsonError(error);
  }
}
