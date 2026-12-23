import { requireManager } from "@/lib/access";
import { federalDepositSummary } from "@/lib/tax-deposit";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const rawId = (await context.params).id;
    if (!/^\d{1,10}$/.test(rawId)) throw new HttpError(404, "Pay run was not found.");
    const runId = requiredId(rawId, "Pay run");
    const summary = await federalDepositSummary(manager.companyId, runId);
    return Response.json({ summary }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
