import { hideEmployeePay, requireCompany, runsPayroll, seesTeam, viewerJson } from "@/lib/access";
import { businessToday, isIsoDate, startOfWeek, weekDays } from "@/lib/dates";
import { coverageRulesFor, findCoverageGaps, overtimeFromHours, roundHours, scheduledHoursByEmployee } from "@/lib/labor";
import { getCompanyProfile, listDepartments, listEmployees, listShifts } from "@/lib/queries";
import { HttpError, jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewer = await requireCompany(request);
    if (viewer instanceof Response) return viewer;
    const url = new URL(request.url);
    const weekParam = url.searchParams.get("week") ?? businessToday();
    if (!isIsoDate(weekParam)) throw new HttpError(400, "Week must be a date.");
    const weekStart = startOfWeek(weekParam);
    const days = weekDays(weekStart);
    const weekEnd = days[6];
    const [company, departments, employees, shifts] = await Promise.all([
      getCompanyProfile(viewer.companyId),
      listDepartments(viewer.companyId),
      listEmployees(viewer.companyId),
      listShifts(viewer.companyId, weekStart, weekEnd),
    ]);
    const hours = scheduledHoursByEmployee(shifts);
    const teamRequested = url.searchParams.get("view") === "team";
    const team = seesTeam(viewer.role) || teamRequested;
    const payroll = runsPayroll(viewer.role);
    const visibleEmployees = team ? employees : employees.filter((employee) => employee.id === viewer.employeeId);
    const visibleShifts = team ? shifts : shifts.filter((shift) => shift.employeeId === viewer.employeeId);
    const staff = visibleEmployees
      .filter((employee) => employee.status !== "inactive" && employee.status !== "terminated")
      .map((employee) => {
        const row = {
          ...(payroll ? employee : hideEmployeePay(employee)),
          scheduledHours: roundHours(hours.get(employee.id) ?? 0),
          shifts: visibleShifts.filter((shift) => shift.employeeId === employee.id),
        };
        return row;
      });

    return viewerJson({
      weekStart,
      weekEnd,
      days,
      departments,
      employees: staff,
      shifts: visibleShifts,
      gaps: seesTeam(viewer.role) ? findCoverageGaps(shifts, days, coverageRulesFor(company.industry, departments)) : [],
      overtimeRisks: payroll ? overtimeFromHours(employees, hours, "scheduled") : [],
    });
  } catch (error) {
    return jsonError(error);
  }
}
