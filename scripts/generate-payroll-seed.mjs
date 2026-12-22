import { writeFile } from "node:fs/promises";

const patterns = {
  1: { days: [1, 2, 3, 4, 5], start: "08:00", end: "16:30", dept: 1, rate: 32 },
  2: { days: [2, 3, 4, 5, 6, 0], start: "14:00", end: "22:00", dept: 1, rate: 26.5 },
  3: { days: [1, 2, 3, 4, 5, 6], start: "11:00", end: "21:30", dept: 2, rate: 19.5 },
  4: { days: [1, 2, 3, 4, 5, 6, 0], start: "15:00", end: "22:00", dept: 2, rate: 15 },
  5: { days: [1, 2, 3, 4, 5, 0], start: "07:00", end: "15:00", dept: 2, rate: 15.25 },
  6: { days: [2, 4, 5, 6, 0], start: "11:00", end: "21:30", dept: 2, rate: 14.5 },
  8: { days: [1, 2, 3, 4, 5, 6, 0], start: "14:00", end: "22:00", dept: 3, rate: 28 },
  9: { days: [1, 2, 3, 4, 5, 6], start: "06:30", end: "15:00", dept: 3, rate: 18 },
  10: { days: [1, 2, 3, 5, 6, 0], start: "14:00", end: "22:00", dept: 3, rate: 17.5 },
  11: { days: [1, 2, 3, 4, 5], start: "06:30", end: "14:30", dept: 3, rate: 16 },
  12: { days: [1, 2, 3, 4, 5, 6, 0], start: "16:00", end: "22:30", dept: 4, rate: 16.75 },
};

const withholding = {
  1: 0.22,
  2: 0.2,
  3: 0.18,
  4: 0.16,
  5: 0.16,
  6: 0.15,
  7: 0.16,
  8: 0.2,
  9: 0.17,
  10: 0.17,
  11: 0.15,
  12: 0.16,
};

const tipRoles = new Set([3, 4, 5, 6, 12]);

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekday(iso) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

function minutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function paidHours(start, end, breakMinutes) {
  return Math.max(0, minutes(end) - minutes(start) - breakMinutes) / 60;
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function tipsFor(employeeId, date) {
  if (!tipRoles.has(employeeId)) return 0;
  const day = weekday(date);
  const base = employeeId === 12 ? 68 : employeeId === 3 ? 54 : 46;
  return round(base + (day === 5 || day === 6 ? 18 : 0) + (employeeId % 3) * 3.5);
}

const shifts = [];
const timesheets = [];
let shiftId = 131;
let timesheetId = 69;

for (const weekStart of ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"]) {
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(weekStart, offset);
    const day = weekday(date);
    for (const [employeeId, pattern] of Object.entries(patterns)) {
      const id = Number(employeeId);
      if (!pattern.days.includes(day)) continue;
      let start = pattern.start;
      let end = pattern.end;
      if (id === 2 && (day === 6 || day === 0)) {
        start = "10:00";
        end = "18:00";
      }
      shifts.push({ id: shiftId, employeeId: id, departmentId: pattern.dept, date, start, end });
      const breakMinutes = minutes(end) - minutes(start) >= 360 ? 30 : 15;
      timesheets.push({
        id: timesheetId,
        employeeId: id,
        date,
        clockIn: start,
        clockOut: end,
        breakMinutes,
        tips: tipsFor(id, date),
        shiftId,
        rate: pattern.rate,
      });
      shiftId += 1;
      timesheetId += 1;
    }
  }
}

function stubsFor(start, end) {
  const rows = timesheets.filter((row) => row.date >= start && row.date <= end);
  const byEmployee = new Map();
  for (const row of rows) {
    const current = byEmployee.get(row.employeeId) ?? {
      employeeId: row.employeeId,
      rate: row.rate,
      tips: 0,
      weeks: new Map(),
    };
    current.tips += row.tips;
    const week = addDays(row.date, -((weekday(row.date) + 6) % 7));
    current.weeks.set(week, (current.weeks.get(week) ?? 0) + paidHours(row.clockIn, row.clockOut, row.breakMinutes));
    byEmployee.set(row.employeeId, current);
  }
  return [...byEmployee.values()].map((entry) => {
    let regularHours = 0;
    let overtimeHours = 0;
    for (const hours of entry.weeks.values()) {
      regularHours += Math.min(hours, 40);
      overtimeHours += Math.max(0, hours - 40);
    }
    const regularPay = round(regularHours * entry.rate);
    const overtimePay = round(overtimeHours * entry.rate * 1.5);
    const tips = round(entry.tips);
    const gross = round(regularPay + overtimePay + tips);
    const withheld = round(gross * withholding[entry.employeeId]);
    return {
      employeeId: entry.employeeId,
      regularHours: round(regularHours),
      overtimeHours: round(overtimeHours),
      rate: entry.rate,
      regularPay,
      overtimePay,
      tips,
      gross,
      withholding: withheld,
      net: round(gross - withheld),
    };
  });
}

const paidStubs = stubsFor("2026-11-16", "2026-11-29");
const gross = round(paidStubs.reduce((sum, row) => sum + row.gross, 0));
const net = round(paidStubs.reduce((sum, row) => sum + row.net, 0));

const lines = [];
lines.push("-- Payroll: withholding, tips, prior periods, and one paid run.");
lines.push("alter table employees add column if not exists withholding_rate numeric(5, 4) not null default 0.1800;");
lines.push("alter table timesheets add column if not exists tips numeric(8, 2) not null default 0;");
lines.push(`
create table pay_runs (
  id serial primary key,
  period_start date not null,
  period_end date not null,
  status text not null check (status in ('processed', 'paid')),
  gross_total numeric(10, 2) not null,
  net_total numeric(10, 2) not null,
  processed_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (period_start, period_end)
);

create table pay_stubs (
  id serial primary key,
  pay_run_id integer not null references pay_runs(id),
  employee_id integer not null references employees(id),
  regular_hours numeric(8, 2) not null,
  overtime_hours numeric(8, 2) not null,
  pay_rate numeric(8, 2) not null,
  regular_pay numeric(10, 2) not null,
  overtime_pay numeric(10, 2) not null,
  tips numeric(10, 2) not null,
  gross_pay numeric(10, 2) not null,
  withholding numeric(10, 2) not null,
  net_pay numeric(10, 2) not null,
  unique (pay_run_id, employee_id)
);

create index pay_stubs_run_idx on pay_stubs (pay_run_id);
`);

for (const [id, rate] of Object.entries(withholding)) {
  lines.push(`update employees set withholding_rate = ${rate} where id = ${id};`);
}

lines.push(`
update timesheets
set tips = case
  when employee_id = 12 then 68
  when employee_id = 3 then 54
  when employee_id in (4, 5, 6) then 46
  else 0
end
where work_date between '2026-12-14' and '2026-12-21';
`);

lines.push(
  "insert into shifts (id, employee_id, department_id, shift_date, start_time, end_time, notes) values\n" +
    shifts
      .map((shift) => `  (${shift.id}, ${shift.employeeId}, ${shift.departmentId}, '${shift.date}', '${shift.start}', '${shift.end}', '')`)
      .join(",\n") +
    ";",
);
lines.push(`select setval('shifts_id_seq', ${shiftId - 1});`);
lines.push("");
lines.push(
  "insert into timesheets (id, employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, shift_id, tips) values\n" +
    timesheets
      .map(
        (row) =>
          `  (${row.id}, ${row.employeeId}, '${row.date}', '${row.clockIn}', '${row.clockOut}', ${row.breakMinutes}, 'approved', '', ${row.shiftId}, ${row.tips})`,
      )
      .join(",\n") +
    ";",
);
lines.push(`select setval('timesheets_id_seq', ${timesheetId - 1});`);
lines.push("");
lines.push(
  `insert into pay_runs (id, period_start, period_end, status, gross_total, net_total, processed_at, paid_at)
values (1, '2026-11-16', '2026-11-29', 'paid', ${gross}, ${net}, '2026-11-30 16:00:00+00', '2026-12-04 15:00:00+00');`,
);
lines.push("select setval('pay_runs_id_seq', 1);");
lines.push(
  "insert into pay_stubs (pay_run_id, employee_id, regular_hours, overtime_hours, pay_rate, regular_pay, overtime_pay, tips, gross_pay, withholding, net_pay) values\n" +
    paidStubs
      .map(
        (row) =>
          `  (1, ${row.employeeId}, ${row.regularHours}, ${row.overtimeHours}, ${row.rate}, ${row.regularPay}, ${row.overtimePay}, ${row.tips}, ${row.gross}, ${row.withholding}, ${row.net})`,
      )
      .join(",\n") +
    ";",
);
lines.push("");

await writeFile(new URL("../migrations/003_payroll.sql", import.meta.url), lines.join("\n"));
console.log(`prior shifts ${shifts.length}, timesheets ${timesheets.length}, paid stubs ${paidStubs.length}, gross ${gross}, net ${net}`);
