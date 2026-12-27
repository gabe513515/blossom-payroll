import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { GET as getPayBreakdown } from "../src/app/api/pay-breakdown/route";
import { GET as getSchedule } from "../src/app/api/schedule/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { formatWeekSpan, holidayLabel } from "../src/lib/clock-format";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

async function cookieFor(email: string, name: string) {
  const { account } = await createPasswordAccount({
    name,
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const setCookie = await createSessionCookie(new Request("http://127.0.0.1/"), {
    sub: accountSub(account),
    email: email.toLowerCase(),
    name,
    emailVerified: true,
  });
  return setCookie.split(";")[0];
}

describe("schedule week labels", () => {
  it("labels Christmas Eve and formats a Monday-Sunday span", () => {
    assert.equal(holidayLabel("2026-12-24"), "Christmas Eve");
    assert.equal(holidayLabel("2026-12-25"), "Christmas Day");
    assert.equal(formatWeekSpan("2026-12-21", "2026-12-27"), "Mon, Dec 21, 2026 - Sun, Dec 27, 2026");
  });
});

describe("schedule team view and pay breakdown permissions", () => {
  it("lets an employee open My Team without pay rates and keeps another employee's pay closed", async () => {
    const email = `jordan.schedule.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 4 and company_id = 1", [email]);
    const cookie = await cookieFor(email, "Jordan Hale");

    const mine = await getSchedule(new Request("http://127.0.0.1/api/schedule?week=2026-12-27", { headers: { cookie } }));
    assert.equal(mine.status, 200);
    const mineBody = (await mine.json()) as { employees: Array<{ id: number; payRate: number }> };
    assert.equal(mineBody.employees.every((employee) => employee.id === 4), true);

    const team = await getSchedule(new Request("http://127.0.0.1/api/schedule?week=2026-12-27&view=team", { headers: { cookie } }));
    assert.equal(team.status, 200);
    const teamBody = (await team.json()) as { employees: Array<{ id: number; payRate: number }>; shifts: Array<{ employeeId: number }> };
    assert.equal(teamBody.employees.length > 1, true);
    assert.equal(teamBody.employees.every((employee) => employee.payRate === 0), true);
    assert.equal(teamBody.shifts.some((shift) => shift.employeeId !== 4), true);

    const ownPay = await getPayBreakdown(new Request("http://127.0.0.1/api/pay-breakdown?employeeId=4", { headers: { cookie } }));
    assert.equal(ownPay.status, 200);
    const ownBody = (await ownPay.json()) as { employee: { id: number; payRate: number } };
    assert.equal(ownBody.employee.id, 4);
    assert.equal(ownBody.employee.payRate > 0, true);

    const otherPay = await getPayBreakdown(new Request("http://127.0.0.1/api/pay-breakdown?employeeId=5", { headers: { cookie } }));
    assert.equal(otherPay.status, 403);
  });

  it("lets the sample owner inspect an employee's pay breakdown", async () => {
    const cookie = await cookieFor("dev@example.com", "Dev Viewer");
    const response = await getPayBreakdown(new Request("http://127.0.0.1/api/pay-breakdown?employeeId=5", { headers: { cookie } }));
    assert.equal(response.status, 200);
    const body = (await response.json()) as { employee: { firstName: string }; ytd: { year: number } };
    assert.equal(body.employee.firstName, "Amara");
    assert.equal(body.ytd.year > 0, true);
  });
});

describe("schedule and pay view source", () => {
  it("renders My Schedule, My Team, and a masked pay drawer", async () => {
    const schedule = await read("src/app/schedule/page.tsx");
    const drawer = await read("src/components/PayBreakdownDrawer.tsx");
    const masked = await read("src/components/MaskedMoney.tsx");
    assert.match(schedule, /My schedule/);
    assert.match(schedule, /Team schedule/);
    assert.match(schedule, /TeamScheduleMatrix/);
    assert.match(schedule, /Timesheet Manager/);
    assert.doesNotMatch(schedule, /Workforce/);
    const views = await read("src/components/TimesheetManagerViews.tsx");
    assert.doesNotMatch(views, /Workforce/);
    assert.match(schedule, /Coverage/);
    assert.match(schedule, /scheduled \/ /);
    assert.match(schedule, /Copy previous week/);
    assert.match(schedule, /Auto-assign/);
    assert.match(schedule, /Morning 6a/);
    const matrix = await read("src/components/TeamScheduleMatrix.tsx");
    assert.match(matrix, /Add shift/);
    assert.match(schedule, /No shift/);
    assert.match(schedule, /Today/);
    assert.match(schedule, /view=team/);
    assert.match(drawer, /Show pay/);
    assert.match(drawer, /Hide pay/);
    assert.match(masked, /\$\*\*\*/);
    assert.match(drawer, /Federal withholding/);
  });
});
