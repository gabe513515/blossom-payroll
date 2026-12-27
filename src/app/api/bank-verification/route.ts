import { requireCompany, viewerJson } from "@/lib/access";
import { confirmMicrodeposits, startMicrodepositVerification } from "@/lib/bank-verification";
import { asRecord, HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const body = asRecord(await request.json());
    const employeeId = requiredId(body.employeeId, "Employee");
    const payroll = viewer.role === "admin" || viewer.role === "specialist";
    if (!payroll && viewer.employeeId !== employeeId) throw new HttpError(403, "You can verify only your own bank account.");
    if (body.action === "confirm") {
      return viewerJson(await confirmMicrodeposits(viewer.companyId, employeeId, String(body.amountA ?? ""), String(body.amountB ?? "")));
    }
    return viewerJson(await startMicrodepositVerification(viewer.companyId, employeeId));
  } catch (error) {
    return jsonError(error);
  }
}
