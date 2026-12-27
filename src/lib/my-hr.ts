import type { CompanyViewer } from "./access";
import { loadClockHome } from "./clock-home";
import { loadOwnCorrectiveRecord } from "./corrective-actions";
import { loadPayBreakdown } from "./pay-breakdown";
import { listBenefits, listEnrollments } from "./people";
import { ensurePtoBalance } from "./pto";
import { getCompanyProfile, getEmployee, listPolicies } from "./queries";
import { paydayFor } from "./payroll";
import { asPayFrequency } from "./pay-schedule";
import { businessToday, payPeriodFor } from "./dates";
import { sql } from "./db";
import { HttpError } from "./validate";

export async function loadMyHr(viewer: CompanyViewer) {
  if (viewer.employeeId == null) {
    throw new HttpError(400, "Link your staff record to open My HR.");
  }
  const employee = await getEmployee(viewer.companyId, viewer.employeeId);
  if (!employee) throw new HttpError(404, "Employee was not found.");
  const company = await getCompanyProfile(viewer.companyId);
  const today = businessToday(company.timezone);
  const period = payPeriodFor(today, asPayFrequency(company.pay_schedule));
  const payday = paydayFor(period.end, asPayFrequency(company.pay_schedule), Number(company.payday_offset_days ?? 5));

  const [pay, clock, ptoBalance, policies, benefits, enrollments, corrective, documents] = await Promise.all([
    loadPayBreakdown(viewer, viewer.employeeId),
    loadClockHome(viewer),
    ensurePtoBalance(viewer.companyId, viewer.employeeId),
    listPolicies(viewer.companyId),
    listBenefits(viewer.companyId),
    listEnrollments(viewer.companyId),
    loadOwnCorrectiveRecord(viewer),
    sql<{ id: number; title: string; category: string; requiresAck: boolean | number; acknowledged: boolean | number }>(
      `select d.id, d.title, d.category, d.requires_ack as "requiresAck",
              exists(select 1 from document_acknowledgments a where a.document_id = d.id and a.employee_id = $2) as acknowledged
       from company_documents d
       where d.company_id = $1
       order by d.title`,
      [viewer.companyId, viewer.employeeId],
    ),
  ]);

  const myEnrollments = enrollments.filter((row) => row.employeeId === viewer.employeeId);

  return {
    employee: {
      id: employee.id,
      firstName: employee.firstName,
      lastName: employee.lastName,
      role: employee.role,
      departmentName: employee.departmentName,
      email: employee.email,
      phone: employee.phone,
      hireDate: employee.hireDate,
      workerType: employee.workerType ?? "w2",
      payFrequency: employee.payFrequency,
      status: employee.status,
    },
    pay,
    payday,
    clock: {
      today: clock.today,
      status: clock.state,
      nextShifts: clock.shifts,
      punchesToday: clock.punches.length,
    },
    ptoBalance,
    benefits: benefits.map((benefit) => ({
      id: benefit.id,
      name: benefit.name,
      category: benefit.category,
      summary: benefit.summary,
      status: myEnrollments.find((row) => row.benefitId === benefit.id)?.status ?? "eligible",
    })),
    policies: policies.slice(0, 8).map((policy) => ({
      id: policy.id,
      title: policy.title,
      category: policy.category,
      summary: policy.summary,
    })),
    documents: documents.map((doc) => ({
      id: doc.id,
      title: doc.title,
      category: doc.category,
      requiresAck: Boolean(doc.requiresAck),
      acknowledged: Boolean(doc.acknowledged),
    })),
    corrective: {
      standing: corrective.standing,
      standingLabel: corrective.standingLabel,
      actions: corrective.actions,
    },
  };
}
