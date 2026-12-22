import { requireManager, viewerJson } from "@/lib/access";
import { listRunEmployeeIds, loadPrintableStub } from "@/lib/paystubs";
import { jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ runId: string }> }) {
  try {
    const viewer = await requireManager(request);
    if (viewer instanceof Response) return viewer;
    const runId = requiredId((await context.params).runId, "Pay run");
    const ids = await listRunEmployeeIds(viewer.companyId, runId);
    const stubs = [];
    for (const employeeId of ids) {
      stubs.push(await loadPrintableStub(viewer.companyId, runId, employeeId));
    }
    return viewerJson({ stubs });
  } catch (error) {
    return jsonError(error);
  }
}
