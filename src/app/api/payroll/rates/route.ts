import { requireManager, viewerJson } from "@/lib/access";
import { addPayRate, listPayRates } from "@/lib/payroll-extras";
import { asRecord, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const employeeId = requiredId(new URL(request.url).searchParams.get("employeeId"), "Employee");
    return viewerJson({ rates: await listPayRates(manager.companyId, employeeId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const body = asRecord(await request.json());
    await addPayRate(
      manager.companyId,
      requiredId(body.employeeId, "Employee"),
      String(body.jobCode ?? ""),
      String(body.label ?? ""),
      Number(body.hourlyRate ?? 0),
    );
    return viewerJson({ ok: true }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
