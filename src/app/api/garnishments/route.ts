import { requireManager, viewerJson } from "@/lib/access";
import { listGarnishments, saveGarnishment } from "@/lib/garnishments";
import { asRecord, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const url = new URL(request.url);
    const employeeId = url.searchParams.get("employeeId");
    return viewerJson({ orders: await listGarnishments(manager.companyId, employeeId ? Number(employeeId) : undefined) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    const order = await saveGarnishment(manager.companyId, {
      id: body.id ? requiredId(body.id, "Garnishment") : undefined,
      employeeId: requiredId(body.employeeId, "Employee"),
      kind: String(body.kind ?? "creditor") as "child_support" | "tax_levy" | "creditor" | "student_loan" | "bankruptcy",
      caseId: String(body.caseId ?? ""),
      payee: String(body.payee ?? ""),
      amount: Number(body.amount ?? 0),
      percent: Number(body.percent ?? 0),
      priority: Number(body.priority ?? 100),
      supportingOthers: Boolean(body.supportingOthers),
      arrearsOver12Weeks: Boolean(body.arrearsOver12Weeks),
      remainingBalance: body.remainingBalance == null || body.remainingBalance === "" ? null : Number(body.remainingBalance),
      active: body.active !== false,
    });
    return viewerJson({ order }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
