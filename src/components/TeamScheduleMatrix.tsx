"use client";

import { EmployeeNameButton } from "@/components/PayBreakdownDrawer";
import { Badge } from "@/components/ui";
import { hoursLabel } from "@/lib/api";
import { holidayLabel } from "@/lib/clock-format";
import { formatTime } from "@/lib/dates";
import type { CoverageGap, Department, Employee, Shift } from "@/lib/types";

type StaffRow = Employee & { scheduledHours: number; shifts: Shift[] };

type TimeOff = { employeeId: number; startsOn: string; endsOn: string };
type CoverageRule = { department: string; start: string; end: string; min: number };

function weekday(date: string) {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

function dayNumber(date: string) {
  return String(Number(date.slice(8, 10)));
}

export function TeamScheduleMatrix({
  days,
  employees,
  departments,
  gaps,
  timeOff,
  coverageRules,
  canEdit,
  today,
  onOpenShift,
  onAddShift,
}: {
  days: string[];
  employees: StaffRow[];
  departments: Department[];
  gaps: CoverageGap[];
  timeOff: TimeOff[];
  coverageRules: CoverageRule[];
  canEdit: boolean;
  today: string;
  onOpenShift: (shift: Shift) => void;
  onAddShift: (employeeId: number, date: string) => void;
}) {
  const grouped = departments
    .map((department) => ({
      department,
      people: employees.filter((employee) => employee.departmentId === department.id),
    }))
    .filter((group) => group.people.length > 0);

  const required = coverageRules.reduce((sum, rule) => sum + rule.min, 0);

  return (
    <div className="-mx-3 overflow-x-auto px-3 [scrollbar-width:thin] md:mx-0 md:px-0">
      <div className="overflow-x-auto rounded-3xl border border-line bg-card">
      <table className="min-w-[980px] w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line bg-paper">
            <th className="sticky left-0 z-10 min-w-[132px] md:min-w-[220px] bg-paper px-3 py-3 font-medium text-pine-deep">Employee</th>
            {days.map((date) => (
              <th key={date} className={`min-w-[108px] md:min-w-[120px] px-2 py-3 text-center font-medium ${date === today ? "bg-[#e7f1ff]" : ""}`}>
                <span className="block text-xs uppercase tracking-wide text-muted">{weekday(date)}</span>
                <span className="block text-pine-deep">{dayNumber(date)}</span>
                {holidayLabel(date) ? <span className="mt-1 block text-[11px] font-medium text-[#8a5a12]">{holidayLabel(date)}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grouped.map((group) => (
            <GroupRows
              key={group.department.id}
              departmentName={group.department.name}
              people={group.people}
              days={days}
              timeOff={timeOff}
              canEdit={canEdit}
              today={today}
              onOpenShift={onOpenShift}
              onAddShift={onAddShift}
            />
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-line bg-paper align-top">
            <th className="sticky left-0 z-10 bg-paper px-3 py-3 text-left font-medium text-pine-deep">Daily coverage</th>
            {days.map((date) => {
              const dayShifts = employees.flatMap((employee) => employee.shifts.filter((shift) => shift.date === date));
              const scheduled = new Set(dayShifts.map((shift) => shift.employeeId)).size;
              const dayGaps = gaps.filter((gap) => gap.date === date);
              const status = scheduled < required || dayGaps.length > 0 ? "Under" : scheduled > required ? "Over" : "On Target";
              const tone = status === "Under" ? "bad" : status === "Over" ? "warn" : "good";
              return (
                <td key={date} className="px-2 py-3 text-center">
                  <p className="font-medium text-pine-deep">
                    {scheduled}/{required || scheduled}
                  </p>
                  <p className="text-xs text-muted">{hoursLabel(dayShifts.reduce((sum, shift) => sum + shiftHours(shift), 0))}</p>
                  <div className="mt-1 flex justify-center">
                    <Badge tone={tone}>{status}</Badge>
                  </div>
                  <ul className="mt-2 grid gap-0.5 text-[11px] text-muted">
                    {departments.map((department) => {
                      const count = dayShifts.filter((shift) => shift.departmentName === department.name).length;
                      const need = coverageRules.find((rule) => rule.department === department.name)?.min ?? 0;
                      if (need === 0 && count === 0) return null;
                      return (
                        <li key={department.id}>
                          {department.name}: {count}/{need || count}
                        </li>
                      );
                    })}
                  </ul>
                </td>
              );
            })}
          </tr>
          <tr className="border-t border-line bg-white">
            <th className="sticky left-0 z-10 bg-white px-3 py-3 text-left font-medium text-pine-deep">Week totals</th>
            <td className="px-3 py-3 text-sm text-pine-deep" colSpan={days.length}>
              {(() => {
                let under = 0;
                let over = 0;
                for (const date of days) {
                  const dayShifts = employees.flatMap((employee) => employee.shifts.filter((shift) => shift.date === date));
                  const scheduled = new Set(dayShifts.map((shift) => shift.employeeId)).size;
                  if (scheduled < required) under += 1;
                  if (scheduled > required) over += 1;
                }
                return `Over coverage days: ${over} · Under coverage days: ${under}`;
              })()}
            </td>
          </tr>
        </tfoot>
      </table>
      </div>
    </div>
  );
}

function shiftHours(shift: Shift) {
  const [startH, startM] = shift.startTime.split(":").map(Number);
  const [endH, endM] = shift.endTime.split(":").map(Number);
  let minutes = endH * 60 + endM - (startH * 60 + startM);
  if (minutes <= 0) minutes += 24 * 60;
  return Math.round((minutes / 60) * 10) / 10;
}

function GroupRows({
  departmentName,
  people,
  days,
  timeOff,
  canEdit,
  today,
  onOpenShift,
  onAddShift,
}: {
  departmentName: string;
  people: StaffRow[];
  days: string[];
  timeOff: TimeOff[];
  canEdit: boolean;
  today: string;
  onOpenShift: (shift: Shift) => void;
  onAddShift: (employeeId: number, date: string) => void;
}) {
  return (
    <>
      <tr className="border-b border-line bg-[#eef4ff]">
        <td className="sticky left-0 z-10 bg-[#eef4ff] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-pine-deep" colSpan={days.length + 1}>
          {departmentName}
        </td>
      </tr>
      {people.map((employee) => (
        <tr key={employee.id} className="border-b border-line">
          <th className="sticky left-0 z-10 bg-card px-3 py-3 text-left font-normal">
            <EmployeeNameButton employeeId={employee.id}>
              {employee.firstName} {employee.lastName}
            </EmployeeNameButton>
            <p className="text-xs text-muted">{employee.role}</p>
            <p className="mt-1 text-xs font-medium text-pine-deep">{hoursLabel(employee.scheduledHours)} scheduled</p>
          </th>
          {days.map((date) => {
            const shifts = employee.shifts.filter((shift) => shift.date === date);
            const off = timeOff.some((row) => row.employeeId === employee.id && row.startsOn <= date && row.endsOn >= date);
            return (
              <td key={date} className={`px-1.5 py-2 align-top ${date === today ? "bg-[#f4f8ff]" : ""}`}>
                {shifts.length > 0 ? (
                  <div className="grid gap-1">
                    {shifts.map((shift) => (
                      <button
                        key={shift.id}
                        type="button"
                        onClick={() => onOpenShift(shift)}
                        className="w-full rounded-2xl bg-[#e7f1ff] px-2 py-2 text-left"
                      >
                        <span className="block text-xs font-medium text-pine-deep">
                          {formatTime(shift.startTime)} – {formatTime(shift.endTime)}
                        </span>
                        <span className="block text-[11px] text-muted">
                          {shift.role}
                          {shift.shiftType === "on_call" ? " · On-Call" : ""}
                          {shift.status === "absent" ? " · Absent" : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : off ? (
                  <div className="rounded-2xl bg-[#f8ead7] px-2 py-2 text-center text-xs font-medium text-[#8a5a12]">PTO</div>
                ) : canEdit ? (
                  <button
                    type="button"
                    onClick={() => onAddShift(employee.id, date)}
                    className="w-full rounded-2xl border border-dashed border-line px-2 py-3 text-xs text-muted"
                  >
                    Add shift
                  </button>
                ) : (
                  <div className="rounded-2xl px-2 py-3 text-center text-xs text-muted">Off</div>
                )}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
