import { requireManager, viewerJson } from "@/lib/access";
import { reviewExpenseReimbursement } from "@/lib/expenses";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function parsePositiveInt(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${label} must be a positive integer.`);
  return n;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const { id } = await context.params;
    const expenseId = parsePositiveInt(id, "Expense ID");
    const body = asRecord(await request.json());
    const decision = String(body.decision ?? body.status ?? "");
    if (decision !== "approved" && decision !== "denied") {
      throw new HttpError(400, "Decision must be approved or denied.");
    }
    const expense = await reviewExpenseReimbursement({
      companyId: manager.companyId,
      id: expenseId,
      decision,
      reviewNote: typeof body.reviewNote === "string" ? body.reviewNote : undefined,
      actorSub: manager.sub,
      actorEmail: manager.email,
    });
    return viewerJson({ expense });
  } catch (error) {
    return jsonError(error);
  }
}
