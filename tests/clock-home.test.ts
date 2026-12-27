import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { GET as getClock } from "../src/app/api/clock/route";
import { GET as getPunches } from "../src/app/api/punches/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import {
  formatLastClock,
  formatShiftPill,
  holidayLabel,
  punchStateLabel,
  segmentsForShift,
} from "../src/lib/clock-format";
import { loadClockHome } from "../src/lib/clock-home";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

async function employeeCookie(email: string, name: string) {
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

describe("clock home schedule and last punch formatting", () => {
  it("labels Christmas Day and leaves a regular Sunday unlabeled", () => {
    assert.equal(holidayLabel("2026-12-24"), "Christmas Eve");
    assert.equal(holidayLabel("2026-12-25"), "Christmas Day");
    assert.equal(holidayLabel("2026-12-27"), null);
    assert.equal(holidayLabel("2026-01-01"), "New Year's Day");
  });

  it("splits a qualifying shift into work and meal segments from company meal rules", () => {
    const segments = segmentsForShift(
      {
        id: 127,
        date: "2026-12-27",
        startTime: "07:00",
        endTime: "15:00",
        notes: "",
        role: "Server",
        departmentName: "Front of House",
      },
      { mealBreakMinutes: 30, mealRequiredAfterHours: 6, mealPaid: false },
    );
    assert.deepEqual(
      segments.map((segment) => [segment.activity, segment.startTime, segment.endTime]),
      [
        ["WRK", "07:00", "10:45"],
        ["MEAL", "10:45", "11:15"],
        ["WRK", "11:15", "15:00"],
      ],
    );
    assert.equal(formatShiftPill("07:00", "15:00"), "7:00a-3:00p");
  });

  it("keeps a short shift as a single work segment", () => {
    const segments = segmentsForShift(
      {
        id: 1,
        date: "2026-12-27",
        startTime: "15:00",
        endTime: "19:00",
        notes: "",
        role: "Server",
        departmentName: "Front of House",
      },
      { mealBreakMinutes: 30, mealRequiredAfterHours: 6, mealPaid: false },
    );
    assert.equal(segments.length, 1);
    assert.equal(segments[0]?.activity, "WRK");
  });

  it("formats the last clock stamp with weekday, compact time, and ON/OFF state", () => {
    assert.equal(punchStateLabel("clock_out"), "OFF");
    assert.equal(punchStateLabel("clock_in"), "ON");
    const label = formatLastClock("2026-12-25T20:04:00.000Z", "clock_out", "America/Chicago");
    assert.match(label, /Fri Dec 25, 2026/);
    assert.match(label, /2:04p - OFF/);
  });
});

describe("clock home API", () => {
  it("returns today's real shift, meal segments, and punch state for a linked employee", async () => {
    const email = `amara.clock.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 5 and company_id = 1", [email]);
    const cookie = await employeeCookie(email, "Amara Okonkwo");
    const response = await getClock(new Request("http://127.0.0.1/api/clock", { headers: { cookie } }));
    assert.equal(response.status, 200);
    const body = (await response.json()) as Awaited<ReturnType<typeof loadClockHome>>;
    assert.equal(body.linked, true);
    assert.equal(body.employee?.name, "Amara Okonkwo");
    assert.equal(body.employee?.role, "Server");
    assert.ok(body.today);
    if (body.today === "2026-12-27") {
      assert.equal(body.shifts.some((shift) => shift.startTime === "07:00" && shift.endTime === "15:00"), true);
      assert.equal(body.segments.some((segment) => segment.activity === "MEAL"), true);
    } else {
      assert.equal(Array.isArray(body.shifts), true);
      assert.equal(Array.isArray(body.segments), true);
    }
    assert.equal(Array.isArray(body.messages), true);
    assert.equal(body.state?.clockedIn, false);

    const punches = await getPunches(new Request("http://127.0.0.1/api/punches", { headers: { cookie } }));
    assert.equal(punches.status, 200);
    const punchBody = (await punches.json()) as { lastPunchAt: string | null };
    assert.equal("lastPunchAt" in punchBody, true);
  });

  it("lets an owner without an employee record open clock home without a 400", async () => {
    const payload = await loadClockHome({
      sub: "user:dev",
      role: "admin",
      level: "manager",
      firm: false,
      employeeId: null,
      companyId: 1,
      companyName: "Sample Employer",
      name: "Dev Viewer",
      email: "dev@example.com",
      linked: false,
      emailVerified: true,
    });
    assert.equal(payload.linked, false);
    assert.equal(payload.state, null);
    assert.deepEqual(payload.shifts, []);
  });
});

describe("clock page redesign", () => {
  it("uses the mobile clock desk with ON/OFF actions, messages, and today's schedule", async () => {
    const page = await read("src/app/clock/page.tsx");
    const desk = await read("src/components/ClockDesk.tsx");
    assert.match(page, /ClockDesk/);
    assert.match(desk, /Current status/);
    assert.match(desk, /Notices and updates/);
    assert.match(desk, /Open schedule/);
    assert.match(desk, /Last punch/);
    assert.match(desk, /Clock in/);
    assert.match(desk, /variant="clockIn"/);
    assert.match(desk, /variant="clockOut"/);
    const button = await read("src/components/ui.tsx");
    assert.match(button, /clockIn: "bg-\[#16A34A\]/);
    assert.match(button, /clockOut: "bg-\[#991B1B\]/);
    assert.match(button, /disabled:opacity-90/);
    const theme = await read("src/app/globals.css");
    assert.match(theme, /--pine: #1d4ed8/);
    assert.match(theme, /--card: #ffffff/);
    assert.match(desk, /Clock out/);
    assert.match(desk, /Start meal/);
    assert.match(desk, /Timesheet Approval|ClockInTimesheetReview/);
    assert.match(desk, /setReviewOpen\(true\)/);
    assert.match(desk, /clock.punch\("clock_out"\)/);
    assert.match(desk, /\/api\/clock/);
  });
});
