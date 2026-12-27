import { requireManager } from "@/lib/access";
import { decryptSecret } from "@/lib/crypto-secret";
import { sql } from "@/lib/db";
import {
  build1099NecIrisCsv,
  build1099NecIrisJson,
  buildForm940EfilePayload,
  buildForm941EfilePayload,
  buildW2Efw2File,
} from "@/lib/efile-payloads";
import { getCompanyProfile } from "@/lib/queries";
import { calculateForm940, calculateForm941, contractor1099Summary } from "@/lib/year-end";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") ?? "w2-efw2";
    const year = Number(url.searchParams.get("year") ?? new Date().getFullYear());
    const quarter = Math.min(4, Math.max(1, Number(url.searchParams.get("quarter") ?? 1))) as 1 | 2 | 3 | 4;
    const [company, einRows] = await Promise.all([
      getCompanyProfile(manager.companyId),
      sql<{ ein: string | null }>("select ein from companies where id = $1", [manager.companyId]),
    ]);
    const ein = decryptSecret(einRows[0]?.ein ?? "").trim() || "000000000";
    const state = company.tax_state || "TX";

    if (kind === "w2-efw2") {
      const rows = await sql<{
        first_name: string;
        last_name: string;
        address: string | null;
        state: string | null;
        gross: string;
        fed: string;
        st: string;
        ss: string;
        med: string;
      }>(
        `select e.first_name, e.last_name, e.address, e.state,
                coalesce(sum(s.gross_pay), 0)::text as gross,
                coalesce(sum(s.federal_withholding), 0)::text as fed,
                coalesce(sum(s.state_withholding), 0)::text as st,
                coalesce(sum(s.social_security), 0)::text as ss,
                coalesce(sum(s.medicare), 0)::text as med
         from employees e
         left join pay_stubs s on s.employee_id = e.id
         left join pay_runs r on r.id = s.pay_run_id and r.status <> 'voided'
         where e.company_id = $1 and coalesce(e.worker_type, 'w2') <> '1099'
         group by e.id, e.first_name, e.last_name, e.address, e.state`,
        [manager.companyId],
      );
      const efw2 = buildW2Efw2File(
        {
          taxYear: year,
          ein,
          companyName: company.name,
          streetAddress: "",
          city: "",
          state,
          zip: "",
          contactName: manager.name,
          contactPhone: "",
          contactEmail: manager.email,
        },
        rows.map((r) => ({
          ssn: "000000000",
          firstName: r.first_name,
          lastName: r.last_name,
          streetAddress: r.address || "",
          city: "",
          state: r.state || state,
          zip: "",
          wages: Number(r.gross),
          federalTaxWithheld: Number(r.fed),
          socialSecurityWages: Number(r.gross),
          socialSecurityTax: Number(r.ss),
          medicareWages: Number(r.gross),
          medicareTax: Number(r.med),
          stateWages: Number(r.gross),
          stateTaxWithheld: Number(r.st),
        })),
      );
      return new Response(efw2.content, {
        status: 200,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-w2-efw2-${year}.txt"`,
          "cache-control": "private, no-store",
        },
      });
    }

    if (kind === "1099-iris-csv" || kind === "1099-iris-json") {
      const contractors = await contractor1099Summary(manager.companyId, year);
      const irisRows = contractors
        .filter((c) => c.requires1099Nec)
        .map((c) => ({
          taxYear: year,
          payerTin: ein,
          payerName: company.name,
          payerAddress: "",
          payerCity: "",
          payerState: state,
          payerZip: "",
          recipientTin: "000000000",
          recipientName: c.contractorName,
          recipientAddress: "",
          recipientCity: "",
          recipientState: state,
          recipientZip: "",
          nonemployeeCompensation: c.totalPaid,
        }));
      if (kind === "1099-iris-json") {
        return Response.json(build1099NecIrisJson(irisRows), {
          headers: { "cache-control": "private, no-store" },
        });
      }
      return new Response(build1099NecIrisCsv(irisRows), {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="blossom-1099-nec-iris-${year}.csv"`,
          "cache-control": "private, no-store",
        },
      });
    }

    if (kind === "941-json") {
      const ws = await calculateForm941(manager.companyId, year, quarter);
      return Response.json(
        buildForm941EfilePayload({
          ein,
          companyName: company.name,
          year,
          quarter,
          employeeCount: ws.employeeCount,
          wagesTipsOtherComp: ws.wagesTipsOtherComp,
          federalIncomeTaxWithheld: ws.federalIncomeTaxWithheld,
          taxableSocialSecurityWages: ws.taxableSocialSecurityWages,
          taxableMedicareWages: ws.taxableMedicareWages,
          additionalMedicareWages: ws.additionalMedicareWages,
          totalDepositsForQuarter: ws.totalTaxLiability,
        }),
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    const ws940 = await calculateForm940(manager.companyId, year);
    return Response.json(
      buildForm940EfilePayload({
        ein,
        companyName: company.name,
        year,
        state,
        totalPaymentsToAllEmployees: ws940.totalPayments,
        paymentsExceedingFutaBase: ws940.paymentsExemptOrExcess,
        futaTaxDepositedForYear: ws940.netFutaTax,
      }),
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
