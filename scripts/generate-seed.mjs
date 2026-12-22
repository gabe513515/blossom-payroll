import { writeFile } from "node:fs/promises";

const departments = [
  [1, "Management", "#1f4d45", 1],
  [2, "Front of House", "#c4622d", 2],
  [3, "Kitchen", "#2f6b4f", 3],
  [4, "Bar", "#6b4c7a", 4],
];

const employees = [
  [1, "Elena", "Vasquez", "General Manager", 1, 32.0, "415-555-0142", "elena.vasquez@blossompayroll.example", "2019-03-12", "active"],
  [2, "Marcus", "Chen", "Assistant Manager", 1, 26.5, "415-555-0198", "marcus.chen@blossompayroll.example", "2021-06-01", "active"],
  [3, "Priya", "Shah", "Shift Lead", 2, 19.5, "415-555-0116", "priya.shah@blossompayroll.example", "2022-01-18", "active"],
  [4, "Jordan", "Hale", "Server", 2, 15.0, "415-555-0174", "jordan.hale@blossompayroll.example", "2023-04-09", "active"],
  [5, "Amara", "Okonkwo", "Server", 2, 15.25, "415-555-0133", "amara.okonkwo@blossompayroll.example", "2023-09-22", "active"],
  [6, "Luis", "Romero", "Host", 2, 14.5, "415-555-0161", "luis.romero@blossompayroll.example", "2024-02-05", "active"],
  [7, "Nina", "Petrov", "Server", 2, 15.0, "415-555-0187", "nina.petrov@blossompayroll.example", "2024-08-14", "on_leave"],
  [8, "Samuel", "Ortiz", "Head Chef", 3, 28.0, "415-555-0104", "samuel.ortiz@blossompayroll.example", "2020-11-03", "active"],
  [9, "Hana", "Kim", "Line Cook", 3, 18.0, "415-555-0129", "hana.kim@blossompayroll.example", "2022-07-11", "active"],
  [10, "Diego", "Alvarez", "Line Cook", 3, 17.5, "415-555-0155", "diego.alvarez@blossompayroll.example", "2023-12-02", "active"],
  [11, "Grace", "Whitfield", "Prep Cook", 3, 16.0, "415-555-0180", "grace.whitfield@blossompayroll.example", "2025-01-20", "active"],
  [12, "Theo", "Brennan", "Bartender", 4, 16.75, "415-555-0148", "theo.brennan@blossompayroll.example", "2022-10-30", "active"],
];

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekday(iso) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

const patterns = {
  1: { days: [1, 2, 3, 4, 5], start: "08:00", end: "16:30" },
  2: { days: [2, 3, 4, 5, 6, 0], start: "14:00", end: "22:00" },
  3: { days: [1, 2, 3, 4, 5, 6], start: "11:00", end: "21:30" },
  4: { days: [1, 2, 3, 4, 5, 6, 0], start: "15:00", end: "22:00" },
  5: { days: [1, 2, 3, 4, 5, 0], start: "07:00", end: "15:00" },
  6: { days: [2, 4, 5, 6, 0], start: "11:00", end: "21:30" },
  8: { days: [1, 2, 3, 4, 5, 6, 0], start: "14:00", end: "22:00" },
  9: { days: [1, 2, 3, 4, 5, 6], start: "06:30", end: "15:00" },
  10: { days: [1, 2, 3, 5, 6, 0], start: "14:00", end: "22:00" },
  11: { days: [1, 2, 3, 4, 5], start: "06:30", end: "14:30" },
  12: { days: [1, 2, 3, 4, 5, 6, 0], start: "16:00", end: "22:30" },
};

const deptOf = Object.fromEntries(employees.map((row) => [row[0], row[4]]));

const shifts = [];
let shiftId = 1;
for (const weekStart of ["2026-12-14", "2026-12-21"]) {
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(weekStart, offset);
    const day = weekday(date);
    for (const [employeeId, pattern] of Object.entries(patterns)) {
      const id = Number(employeeId);
      if (!pattern.days.includes(day)) continue;
      if (weekStart === "2026-12-21" && id === 12 && day === 0) continue;
      if (id === 2 && (day === 6 || day === 0)) {
        shifts.push({
          id: shiftId,
          employeeId: id,
          departmentId: deptOf[id],
          date,
          start: "10:00",
          end: "18:00",
          notes: "",
        });
        shiftId += 1;
        continue;
      }
      if (weekStart === "2026-12-14" && id === 4 && day === 1) continue;
      const notes =
        weekStart === "2026-12-21" && id === 3 && day === 6
          ? "Covering the holiday brunch rush"
          : "";
      shifts.push({
        id: shiftId,
        employeeId: id,
        departmentId: deptOf[id],
        date,
        start: pattern.start,
        end: pattern.end,
        notes,
      });
      shiftId += 1;
    }
  }
}

function minutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function hhmm(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const timesheets = [];
let timesheetId = 1;
for (const shift of shifts) {
  if (shift.date > "2026-12-21") continue;
  if (shift.date === "2026-12-21" && minutes(shift.end) > 16 * 60) continue;

  let clockIn = minutes(shift.start) + (shift.employeeId % 3 === 0 ? 4 : 0);
  let clockOut = minutes(shift.end) + (shift.employeeId === 9 ? 20 : 0);
  let breakMinutes = minutes(shift.end) - minutes(shift.start) >= 360 ? 30 : 15;
  let status = shift.date <= "2026-12-18" ? "approved" : "pending";
  let note = "";

  if (shift.employeeId === 4 && shift.date === "2026-12-18") {
    clockOut += 35;
    status = "flagged";
    note = "Stayed through a late close. Confirm the extra 35 minutes before payroll.";
  }
  if (shift.employeeId === 9 && shift.date === "2026-12-19") {
    note = "Opened early for a catering prep. Overtime week.";
  }
  if (shift.employeeId === 6 && shift.date === "2026-12-20") {
    clockIn += 12;
    status = "pending";
    note = "Arrived 12 minutes late. Waiting on the floor lead note.";
  }
  if (shift.date === "2026-12-21") {
    status = "pending";
  }

  timesheets.push({
    id: timesheetId,
    employeeId: shift.employeeId,
    date: shift.date,
    clockIn: hhmm(clockIn),
    clockOut: hhmm(clockOut),
    breakMinutes,
    status,
    note,
    shiftId: shift.id,
  });
  timesheetId += 1;
}

const policies = [
  [
    "Employee Handbook",
    "Handbook",
    "How Blossom Payroll Services works day to day: hours, uniforms, guest service, and who to call.",
    `Welcome to Blossom Payroll Services

This handbook is the starting point for every manager and team member. It sits alongside the policies in this hub. When a posted policy is more specific than the handbook, follow the policy.

Hours and service
The dining room opens at 7:00 a.m. and the kitchen closes at 10:00 p.m. Bar service runs from 4:00 p.m. until close. Opening leads arrive 30 minutes before the doors. Closing leads stay until the floor, line, and cash drawer are reset.

Uniforms
Front of house wears a clean black shirt, dark trousers, and closed-toe shoes. Kitchen wears the issued coat, hat, and slip-resistant shoes. Name pins are worn on every shift.

Guest recovery
If a guest is unhappy, the shift lead owns the recovery. Comp limits are posted in the office. Anything above the posted limit needs a manager.

Who to call
Schedule changes go to the assistant manager. Payroll questions go to the general manager before noon on the Monday after a pay period closes. Safety incidents are reported the same day.`,
  ],
  [
    "Attendance and Punctuality",
    "Attendance",
    "Clock-in expectations, late arrivals, call-outs, and how missed shifts are recorded.",
    `Show up ready to work at the posted start time. Clock in on the floor tablet no more than seven minutes before the shift.

Late arrival
A clock-in more than seven minutes after the start time is late. Three late arrivals in a rolling 30 days trigger a documented conversation with the manager. A no-call, no-show is grounds for immediate review.

Call-outs
If you cannot work a shift, call the manager on duty at least three hours before the start. Text is not a call-out unless the manager confirms it. Finding your own cover does not replace the call, but a confirmed swap is recorded as covered.

Breaks
Shifts of six hours or more include a 30-minute unpaid meal break. Shorter shifts include a 15-minute paid rest break. Breaks are taken when the floor lead releases you, not during a rush unless coverage is arranged.

Timesheets
Review your punches before the pay period closes. Tell a manager the same day if a clock-in or clock-out is wrong. Managers may adjust a punch and will leave a note explaining the change.`,
  ],
  [
    "Paid Time Off",
    "PTO",
    "How PTO accrues, how to request it, and the blackout dates around holidays.",
    `Full-time team members accrue paid time off starting on the 90th day of employment. Accrual is 0.0385 hours of PTO per hour worked, up to 80 hours a year. Part-time team members accrue at half that rate after one year.

Requests
Submit PTO requests at least 14 days ahead. The manager approves or declines within five days, based on coverage. A request is not approved until it appears on the schedule as time off.

Blackout dates
The week of Thanksgiving, December 23 through January 1, and Mother's Day weekend are blackout dates. Exceptions need the general manager.

Sick time
If you are sick, call out under the attendance policy. Sick time is paid from your PTO balance when you have one. A doctor's note is required after three consecutive missed shifts.

Unused PTO
Up to 40 unused hours carry into the next calendar year. Hours above that are paid out on the first payroll in January.`,
  ],
  [
    "Workplace Safety",
    "Safety",
    "Kitchen, floor, and bar safety rules, plus what to do after an incident.",
    `Every team member is responsible for a safe floor. Report a hazard before the next guest or cook walks through it.

Kitchen
Knives stay in the rack or in hand, never in a sink. Wet floors are marked before anyone walks away. Fryer oil is filtered only by a trained cook, with the basket station clear. Burns are cooled with water, not ice, and reported.

Floor and bar
Broken glass is swept, never picked up by hand. Spills are marked with a wet-floor sign immediately. Kegs are changed by someone trained on the coupler. No one climbs a shelf without a step stool.

Chemicals
Sanitizer, degreaser, and oven cleaner stay in labeled bottles. Never mix chemicals. Safety data sheets are in the office binder and in this hub.

Incidents
Any injury, no matter how small, is reported to the manager on duty before the end of the shift. Use the Incident Report form in this hub. The manager photographs the scene when it is safe to do so and files the report the same day.`,
  ],
  [
    "Code of Conduct",
    "Conduct",
    "Respect, harassment, cash handling, and the standard for how the team treats guests and each other.",
    `Blossom Payroll Services is a workplace where people can do careful work without being belittled, threatened, or singled out.

Respect
Speak to guests and coworkers the way you would want a new hire spoken to on their first shift. Jokes that target race, gender, religion, disability, or orientation are not welcome, including in the kitchen during service.

Harassment
Unwanted comments, touching, or messages are harassment. Tell a manager, or tell the general manager directly if the manager is involved. Reports are reviewed promptly. Retaliation against someone who reports in good faith is itself a violation.

Cash and comps
The drawer is counted at open and close by two people when staffing allows. Personal purchases are rung in before the shift or after clock-out, never during. Unauthorized comps are treated as a cash shortage.

Social media
Do not post guest information, incident details, or photos of coworkers taken at work without their consent. A public complaint about a guest is handled as a conduct issue.

Alcohol
Staff may not drink on shift, including after the last table if they are still clocked in. A team member who appears impaired is sent home and the shift is reviewed.`,
  ],
  [
    "Payroll Schedule",
    "Payroll",
    "Biweekly pay periods, approval deadlines, overtime, and when deposits land.",
    `Blossom Payroll Services pays every other Friday. Each pay period is two weeks, Monday through Sunday.

Current rhythm
A pay period closes on Sunday. Managers approve timesheets by noon on Monday. Payroll is submitted Monday afternoon. Direct deposits land on Friday.

Overtime
Hours over 40 in a single Monday-to-Sunday week are paid at 1.5 times the regular rate. Overtime is calculated by week, not by pay period. A long week cannot be averaged against a short one.

Tips
Card tips are paid on the same Friday as wages. Cash tips are declared at clock-out. Tip adjustments after payroll closes are paid on the following cycle.

Questions
If a deposit looks wrong, tell the general manager before Wednesday of payday week so the correction can still ride that cycle when the bank allows it. Bring the timesheet dates in question.`,
  ],
  [
    "New Hire Onboarding Checklist",
    "Onboarding",
    "The first-week checklist for managers bringing a new team member onto the floor.",
    `Use this checklist during a new hire's first five shifts. The hiring manager initials each line in the personnel folder.

Before day one
Confirm the offer, start date, and uniform sizes. Add the employee to the directory with role, department, pay rate, phone, email, and hire date. Schedule a shadow shift with a trainer.

Day one
Review the handbook, attendance policy, and code of conduct. Issue the uniform and name pin. Walk the exits, extinguishers, first-aid kit, and chemical cabinet. Set up the clock-in profile and watch the first punch.

First week
Shadow at least two services in the assigned department. Complete allergen and sanitizer training for kitchen and bar hires. Introduce the new hire to the closing checklist. Confirm they can find this policy hub on their phone.

End of week one
The trainer and manager sit with the new hire for 15 minutes. Note what is solid and what needs another shadow. File this checklist with the signed handbook acknowledgment.`,
  ],
  [
    "Incident Report Form",
    "Forms",
    "What to record after an injury, guest incident, or property damage, and where the report goes.",
    `Complete this report the same day as the incident. The manager on duty files it with the general manager before leaving.

What happened
Date, time, and exact location. Names of the people involved, including guests if they will give a name. A plain description of what happened, in order, without guessing at fault.

Injury or damage
Body part or property affected. First aid given. Whether anyone left the premises for care. Photos taken, yes or no.

Witnesses
Names and phone numbers of anyone who saw the incident. If a guest declines to leave details, write that down.

Follow-up
Was the hazard corrected before the next shift? Who was told? Any shift coverage changed because someone went home?

Filing
Keep the completed report in the office binder and add a short note on the related timesheet if a punch or shift changed because of the incident. Do not put medical details in the schedule notes.`,
  ],
];

function sqlString(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

const lines = [];
lines.push("-- Seed data for Blossom Payroll Services Sample staff, shifts, timesheets, and policies.");
lines.push("");
lines.push(
  "insert into departments (id, name, color, sort_order) values\n" +
    departments.map((row) => `  (${row[0]}, ${sqlString(row[1])}, ${sqlString(row[2])}, ${row[3]})`).join(",\n") +
    ";",
);
lines.push("select setval('departments_id_seq', 4);");
lines.push("");
lines.push(
  "insert into employees (id, first_name, last_name, role, department_id, pay_rate, phone, email, hire_date, status) values\n" +
    employees
      .map(
        (row) =>
          `  (${row[0]}, ${sqlString(row[1])}, ${sqlString(row[2])}, ${sqlString(row[3])}, ${row[4]}, ${row[5]}, ${sqlString(row[6])}, ${sqlString(row[7])}, ${sqlString(row[8])}, ${sqlString(row[9])})`,
      )
      .join(",\n") +
    ";",
);
lines.push("select setval('employees_id_seq', 12);");
lines.push("");
lines.push(
  "insert into shifts (id, employee_id, department_id, shift_date, start_time, end_time, notes) values\n" +
    shifts
      .map(
        (shift) =>
          `  (${shift.id}, ${shift.employeeId}, ${shift.departmentId}, ${sqlString(shift.date)}, ${sqlString(shift.start)}, ${sqlString(shift.end)}, ${sqlString(shift.notes)})`,
      )
      .join(",\n") +
    ";",
);
lines.push(`select setval('shifts_id_seq', ${shifts.length});`);
lines.push("");
lines.push(
  "insert into timesheets (id, employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, shift_id) values\n" +
    timesheets
      .map(
        (row) =>
          `  (${row.id}, ${row.employeeId}, ${sqlString(row.date)}, ${sqlString(row.clockIn)}, ${sqlString(row.clockOut)}, ${row.breakMinutes}, ${sqlString(row.status)}, ${sqlString(row.note)}, ${row.shiftId})`,
      )
      .join(",\n") +
    ";",
);
lines.push(`select setval('timesheets_id_seq', ${timesheets.length});`);
lines.push("");
lines.push(
  "insert into policies (id, title, category, summary, body) values\n" +
    policies
      .map(
        (row, index) =>
          `  (${index + 1}, ${sqlString(row[0])}, ${sqlString(row[1])}, ${sqlString(row[2])}, ${sqlString(row[3])})`,
      )
      .join(",\n") +
    ";",
);
lines.push(`select setval('policies_id_seq', ${policies.length});`);
lines.push("");

await writeFile(new URL("../migrations/002_seed.sql", import.meta.url), lines.join("\n"));
console.log(`shifts ${shifts.length}, timesheets ${timesheets.length}, policies ${policies.length}`);

const hanaHours = shifts
  .filter((shift) => shift.employeeId === 9 && shift.date >= "2026-12-14" && shift.date <= "2026-12-20")
  .reduce((sum, shift) => sum + (minutes(shift.end) - minutes(shift.start)) / 60, 0);
console.log("Hana scheduled hours week of Dec 14", hanaHours);
