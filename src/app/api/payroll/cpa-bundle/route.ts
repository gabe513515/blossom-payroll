import { requireManager } from "@/lib/access";
import { buildAccountingJournal } from "@/lib/accounting-journal";
import { csvCell } from "@/lib/csv";
import { isIsoDate } from "@/lib/dates";
import { sql } from "@/lib/db";
import { federalDepositSummary } from "@/lib/tax-deposit";
import { buildZip, type ZipEntry } from "@/lib/zip";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

type RunRow = { id: number; period_start: string; period_end: string; status: string; pay_frequency: string };

type StubRow = {
  employee_name: string;
  department_name: string | null;
  worker_type: string | null;
  regular_hours: string | number;
  overtime_hours: string | number;
  gross_pay: string | number;
  federal_withholding: string | number;
  state_withholding: string | number;
  social_security: string | number;
  medicare: string | number;
  additional_medicare: string | number | null;
  retirement_employee: string | number;
  retirement_employer: string | number;
  other_deductions: string | number;
  withholding: string | number;
  net_pay: string | number;
};

function n(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function runFiles(companyId: number, run: RunRow): Promise<ZipEntry[]> {
  const start = String(run.period_start).slice(0, 10);
  const end = String(run.period_end).slice(0, 10);
  const stubs = await sql<StubRow>(
    `select e.first_name || ' ' || e.last_name as employee_name, d.name as department_name, e.worker_type,
            s.regular_hours, s.overtime_hours, s.gross_pay, s.federal_withholding, s.state_withholding,
            s.social_security, s.medicare, s.additional_medicare, s.retirement_employee, s.retirement_employer,
            s.other_deductions, s.withholding, s.net_pay
     from pay_stubs s
     join employees e on e.id = s.employee_id
     left join departments d on d.id = e.department_id
     where s.pay_run_id = $1 and e.company_id = $2
     order by e.last_name, e.first_name`,
    [run.id, companyId],
  );

  const summaryHeader = [
    "Employee",
    "Department",
    "Worker type",
    "Regular hours",
    "Overtime hours",
    "Gross pay",
    "Federal income tax",
    "State income tax",
    "Social Security",
    "Medicare",
    "Additional Medicare",
    "Retirement employee",
    "Retirement employer",
    "Other deductions",
    "Total withholding",
    "Net pay",
  ];
  const summary = [
    `Payroll summary for run #${run.id}, ${start} to ${end} (${run.status})`,
    summaryHeader.join(","),
    ...stubs.map((s) =>
      [
        s.employee_name,
        s.department_name || "General",
        s.worker_type === "1099" ? "1099" : "W-2",
        n(s.regular_hours),
        n(s.overtime_hours),
        n(s.gross_pay).toFixed(2),
        n(s.federal_withholding).toFixed(2),
        n(s.state_withholding).toFixed(2),
        n(s.social_security).toFixed(2),
        n(s.medicare).toFixed(2),
        n(s.additional_medicare).toFixed(2),
        n(s.retirement_employee).toFixed(2),
        n(s.retirement_employer).toFixed(2),
        n(s.other_deductions).toFixed(2),
        n(s.withholding).toFixed(2),
        n(s.net_pay).toFixed(2),
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");

  const journal = buildAccountingJournal({
    runId: run.id,
    periodStart: start,
    periodEnd: end,
    stubs: stubs.map((s) => ({
      departmentName: s.department_name || "General",
      workerType: s.worker_type || "w2",
      grossPay: n(s.gross_pay),
      netPay: n(s.net_pay),
      federalWithholding: n(s.federal_withholding),
      stateWithholding: n(s.state_withholding),
      employeeSocialSecurity: n(s.social_security),
      employeeMedicare: n(s.medicare) + n(s.additional_medicare),
      totalWithholding: n(s.withholding),
    })),
  });

  const deposit = await federalDepositSummary(companyId, run.id);
  const depositCsv = [
    `Tax deposit worksheet for run #${run.id}, ${start} to ${end}`,
    "Line,Amount",
    ["Employee federal income tax withheld", deposit.federalIncomeTax],
    ["Employee Social Security (6.2%)", deposit.employeeSocialSecurity],
    ["Employer Social Security (6.2%)", deposit.employerSocialSecurity],
    ["Employee Medicare (1.45%)", deposit.employeeMedicare],
    ["Additional Medicare Tax withheld (0.9%)", deposit.additionalMedicare],
    ["Employer Medicare (1.45%)", deposit.employerMedicare],
    ["Total Form 941 deposit", deposit.totalForm941Deposit],
    ["FUTA accrual (Form 940, deposited separately)", deposit.futaAccrual],
    ["State income tax withheld", deposit.stateWithholding],
    [`Texas SUTA estimate (${deposit.sutaRatePercent}% on ${deposit.sutaTaxableWages.toFixed(2)} taxable wages, estimate only)`, deposit.sutaEstimate],
  ]
    .map((row) => (typeof row === "string" ? row : row.map((cell) => csvCell(typeof cell === "number" ? cell.toFixed(2) : cell)).join(",")))
    .join("\n");

  const folder = `run-${run.id}-${start}-to-${end}/`;
  return [
    { name: folder + "payroll-summary.csv", content: summary },
    { name: folder + "accounting-journal-entry.csv", content: journal.csv },
    { name: folder + "tax-deposit-worksheet.csv", content: depositCsv },
  ];
}

/** CPA Export Bundle: payroll summary, balanced journal entry, and tax deposit worksheet for one run or a date range. */
export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const { requireStepUp } = await import("@/lib/step-up");
    await requireStepUp(request);
    const url = new URL(request.url);
    const runIdParam = url.searchParams.get("runId");
    let runs: RunRow[] = [];
    let label = "";
    if (runIdParam) {
      if (!/^\d{1,10}$/.test(runIdParam)) throw new HttpError(404, "Pay run was not found.");
      runs = await sql<RunRow>(
        "select id, period_start::text as period_start, period_end::text as period_end, status, pay_frequency from pay_runs where id = $1 and company_id = $2",
        [Number(runIdParam), manager.companyId],
      );
      if (!runs[0]) throw new HttpError(404, "Pay run was not found.");
      label = `run-${runs[0].id}`;
    } else {
      const start = url.searchParams.get("start") ?? "";
      const end = url.searchParams.get("end") ?? "";
      if (!isIsoDate(start) || !isIsoDate(end) || end < start) {
        throw new HttpError(400, "Choose a pay run, or enter a start and end date.");
      }
      runs = await sql<RunRow>(
        `select id, period_start::text as period_start, period_end::text as period_end, status, pay_frequency
         from pay_runs where company_id = $1 and period_end >= $2 and period_start <= $3
         order by period_start asc, id asc`,
        [manager.companyId, start, end],
      );
      if (runs.length === 0) throw new HttpError(404, "No pay runs fall in that date range.");
      label = `${start}-to-${end}`;
    }

    const entries: ZipEntry[] = [
      {
        name: "README.txt",
        content: [
          "Blossom Payroll CPA Export Bundle",
          "",
          "Each run folder contains:",
          "- payroll-summary.csv: every pay stub in the run",
          "- accounting-journal-entry.csv: balanced double-entry debits and credits by department",
          "- tax-deposit-worksheet.csv: federal deposit amounts, FUTA accrual, and a Texas SUTA estimate",
          "",
          "Blossom Payroll does not file or pay payroll taxes. Your business or your CPA files and pays them.",
        ].join("\n"),
      },
    ];
    for (const run of runs) entries.push(...(await runFiles(manager.companyId, run)));
    const zip = buildZip(entries);
    return new Response(zip as unknown as BodyInit, {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="blossom-cpa-bundle-${label}.zip"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
