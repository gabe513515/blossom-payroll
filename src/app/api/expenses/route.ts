import { requireCompany, seesTeam, viewerJson } from "@/lib/access";
import {
  IRS_2027_BUSINESS_MILEAGE_RATE,
  listExpenseReimbursements,
  submitExpenseReimbursement,
  type ExpenseKind,
} from "@/lib/expenses";
import { asRecord, HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

function parsePositiveInt(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${label} must be a positive integer.`);
  return n;
}

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const mineOnly = url.searchParams.get("mine") === "1" || !seesTeam(viewer.role);
    const items = mineOnly
      ? viewer.employeeId == null
        ? []
        : await listExpenseReimbursements({ companyId: viewer.companyId, employeeId: viewer.employeeId })
      : await listExpenseReimbursements({ companyId: viewer.companyId });
    return viewerJson({
      expenses: items,
      irsMileageRate: IRS_2027_BUSINESS_MILEAGE_RATE,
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

    let targetEmployeeId = viewer.employeeId;
    if (seesTeam(viewer.role) && body.employeeId != null && body.employeeId !== "") {
      targetEmployeeId = parsePositiveInt(body.employeeId, "Employee");
    }
    if (targetEmployeeId == null) {
      throw new HttpError(400, "Link your employee record or select an employee to submit an expense.");
    }

    const kind = String(body.kind ?? "expense") as ExpenseKind;
    const expense = await submitExpenseReimbursement({
      companyId: viewer.companyId,
      employeeId: targetEmployeeId,
      kind,
      category: typeof body.category === "string" ? body.category : undefined,
      description: String(body.description ?? ""),
      expenseDate: typeof body.expenseDate === "string" ? body.expenseDate : undefined,
      amount: body.amount != null ? Number(body.amount) : undefined,
      miles: body.miles != null ? Number(body.miles) : undefined,
      receiptNote: typeof body.receiptNote === "string" ? body.receiptNote : undefined,
      actorSub: viewer.sub,
      actorEmail: viewer.email,
    });
    return viewerJson({ expense }, 201);
  } catch (error) {
    return jsonError(error);
  }
}
