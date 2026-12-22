import { viewerJson } from "@/lib/access";
import { posApi, requirePosAddon, requirePosManager } from "@/lib/pos-access";
import { listCashierCandidates, setEmployeeCashier } from "@/lib/pos";
import { asRecord, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const rows = await listCashierCandidates(viewer.companyId);
    return viewerJson({
      employees: rows.map((row) => ({
        id: row.id,
        name: `${row.first_name} ${row.last_name}`.trim(),
        email: row.email,
        cashier: row.pos_cashier === true || row.pos_cashier === 1,
        role: row.app_role,
      })),
    });
  });
}

export async function POST(request: Request) {
  return posApi(async () => {
    const viewer = await requirePosManager(request);
    await requirePosAddon(viewer.companyId);
    const body = asRecord(await request.json());
    await setEmployeeCashier(viewer.companyId, requiredId(body.employeeId, "Employee"), body.cashier === true);
    return viewerJson({ ok: true });
  });
}
