import { requireCompany } from "@/lib/access";
import { decryptSecret } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import { pdfResponse } from "@/lib/pdf";
import { w2Pdf, nec1099Pdf } from "@/lib/tax-forms-pdf";
import { HttpError, jsonError, requiredId } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    if (viewer.role === "admin" || viewer.role === "specialist") {
      const { requireStepUp } = await import("@/lib/step-up");
      await requireStepUp(request);
    }
    const url = new URL(request.url);
    const year = Number(url.searchParams.get("year") ?? new Date().getUTCFullYear());
    const employeeId = url.searchParams.get("employeeId")
      ? requiredId(url.searchParams.get("employeeId"), "Employee")
      : viewer.employeeId;
    if (!employeeId) throw new HttpError(400, "Employee is required.");
    if (viewer.role === "employee" && viewer.employeeId !== employeeId) throw new HttpError(403, "You can download only your own tax forms.");
    const company = (await sql<{ name: string; ein: string }>("select name, ein from companies where id = $1", [viewer.companyId]))[0];
    const employee = (
      await sql<{ first_name: string; last_name: string; worker_type: string; tax_state: string }>(
        "select first_name, last_name, worker_type, tax_state from employees where id = $1 and company_id = $2",
        [employeeId, viewer.companyId],
      )
    )[0];
    if (!company || !employee) throw new HttpError(404, "Employee was not found.");
    const totals = (
      await sql<{ wages: string | number; federal: string | number; ss: string | number; medicare: string | number; state: string | number }>(
        `select coalesce(sum(s.gross_pay),0) as wages, coalesce(sum(s.federal_withholding),0) as federal,
                coalesce(sum(s.social_security),0) as ss, coalesce(sum(s.medicare),0) as medicare,
                coalesce(sum(s.state_withholding),0) as state
         from pay_stubs s join pay_runs r on r.id = s.pay_run_id
         where s.employee_id = $1 and r.company_id = $2 and r.period_end >= $3 and r.period_end < $4
           and r.status <> 'voided'`,
        [employeeId, viewer.companyId, `${year}-01-01`, `${year + 1}-01-01`],
      )
    )[0];
    const name = `${employee.first_name} ${employee.last_name}`;
    if (employee.worker_type === "1099") {
      return pdfResponse(`1099-nec-${year}.pdf`, nec1099Pdf({
        year,
        payerName: company.name,
        ein: decryptSecret(company.ein ?? ""),
        recipient: name,
        amount: Number(totals?.wages ?? 0),
      }));
    }
    return pdfResponse(`w-2-${year}.pdf`, w2Pdf({
      year,
      employerName: company.name,
      ein: decryptSecret(company.ein ?? ""),
      employeeName: name,
      wages: Number(totals?.wages ?? 0),
      federal: Number(totals?.federal ?? 0),
      socialSecurity: Number(totals?.ss ?? 0),
      medicare: Number(totals?.medicare ?? 0),
      state: Number(totals?.state ?? 0),
      stateCode: employee.tax_state,
    }));
  } catch (error) {
    return jsonError(error);
  }
}
