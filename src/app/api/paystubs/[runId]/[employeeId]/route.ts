import { requireCompany, viewerJson } from "@/lib/access";
import { assertStubAccess, loadPrintableStub } from "@/lib/paystubs";
import { jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ runId: string; employeeId: string }> }) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const params = await context.params;
    const runId = requiredId(params.runId, "Pay run");
    const employeeId = requiredId(params.employeeId, "Employee");
    assertStubAccess(viewer, employeeId);
    const stub = await loadPrintableStub(viewer.companyId, runId, employeeId);
    if (viewer.role === "manager") {
      return viewerJson({
        stub: {
          ...stub,
          payRate: 0,
          regularPay: 0,
          overtimePay: 0,
          tips: 0,
          grossPay: 0,
          federalWithholding: 0,
          stateWithholding: 0,
          socialSecurity: 0,
          medicare: 0,
          withholding: 0,
          retirementEmployee: 0,
          retirementEmployer: 0,
          otherDeductions: 0,
          netPay: 0,
          ytd: {
            grossPay: 0,
            federalWithholding: 0,
            stateWithholding: 0,
            socialSecurity: 0,
            medicare: 0,
            withholding: 0,
            retirementEmployee: 0,
            otherDeductions: 0,
            netPay: 0,
          },
        },
      });
    }
    return viewerJson({ stub });
  } catch (error) {
    return jsonError(error);
  }
}
