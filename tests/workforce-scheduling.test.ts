import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as getWorkforce, POST as postWorkforce } from "../src/app/api/schedule/workforce/route";
import { POST as createShift } from "../src/app/api/shifts/route";
import { GET as getBoard } from "../src/app/api/shift-board/route";
import { createPasswordAccount } from "../src/lib/accounts";
import { businessToday } from "../src/lib/dates";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

async function cookieFor(email: string, name: string) {
  const existing = await sql<{ id: number }>("select id from password_accounts where email = $1", [email.toLowerCase()]);
  const account = existing[0]
    ? { id: existing[0].id }
    : (
        await createPasswordAccount({
          name,
          email,
          password: "correct-horse-battery",
          termsAccepted: true,
        })
      ).account;
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const setCookie = await createSessionCookie(new Request("http://127.0.0.1/"), {
    sub: `password:${account.id}`,
    email: email.toLowerCase(),
    name,
    emailVerified: true,
  });
  return setCookie.split(";")[0];
}

describe("workforce scheduling", () => {
  it("records audit history, fair-scheduling incidents, floats, forecasts, and auto-assign previews", async () => {
    const cookie = await cookieFor("dev@example.com", "Dev Viewer");
    const today = businessToday();
    const created = await createShift(
      new Request("http://127.0.0.1/api/shifts", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          employeeId: 6,
          date: today,
          startTime: "18:00",
          endTime: "22:00",
          notes: "Fair scheduling test",
          reason: "Demand Spike",
        }),
      }),
    );
    assert.equal(created.status, 201);

    const deskResponse = await getWorkforce(
      new Request(`http://127.0.0.1/api/schedule/workforce?week=${today}`, { headers: { cookie } }),
    );
    assert.equal(deskResponse.status, 200);
    const desk = (await deskResponse.json()) as {
      staffing: Array<{ departmentName: string }>;
      forecast: { rows: unknown[] };
      audit: Array<{ action: string; reason: string }>;
      incidents: Array<{ reason: string; notifiedAt: string; premiumOwed: boolean }>;
    };
    assert.equal(desk.staffing.length > 0, true);
    assert.equal(desk.forecast.rows.length > 0, true);
    assert.equal(desk.audit.some((event) => event.action === "create" && event.reason === "Demand Spike"), true);
    assert.equal(desk.incidents.some((incident) => incident.reason === "Demand Spike" && incident.notifiedAt && incident.premiumOwed), true);

    const floated = await postWorkforce(
      new Request("http://127.0.0.1/api/schedule/workforce", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          action: "float",
          employeeId: 12,
          targetDepartmentId: 2,
          date: today,
          startTime: "11:00",
          endTime: "15:00",
          reason: "Operational Need",
        }),
      }),
    );
    assert.equal(floated.status, 200);

    const preview = await postWorkforce(
      new Request("http://127.0.0.1/api/schedule/workforce", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ action: "auto-preview", weekStart: today, allowCrossTeam: true }),
      }),
    );
    assert.equal(preview.status, 200);
    const previewBody = (await preview.json()) as { assignments: unknown[]; coverageImprovement: number };
    assert.equal(Array.isArray(previewBody.assignments), true);
    assert.equal(typeof previewBody.coverageImprovement, "number");

    const copied = await postWorkforce(
      new Request("http://127.0.0.1/api/schedule/workforce", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ action: "copy-week", weekStart: today }),
      }),
    );
    assert.equal(copied.status, 200);
    const copiedBody = (await copied.json()) as { createdCount: number };
    assert.equal(typeof copiedBody.createdCount, "number");
  });

  it("routes a noncompliant open-shift claim to manager approval and blocks employees from the manager desk", async () => {
    const adminCookie = await cookieFor("dev@example.com", "Dev Viewer");
    const email = `luis.billboard.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 6 and company_id = 1", [email]);
    const employeeCookie = await cookieFor(email, "Luis Romero");
    const today = businessToday();

    const posted = await postWorkforce(
      new Request("http://127.0.0.1/api/schedule/workforce", {
        method: "POST",
        headers: { cookie: adminCookie, "content-type": "application/json" },
        body: JSON.stringify({
          action: "post",
          departmentId: 2,
          date: today,
          startTime: "10:00",
          endTime: "14:00",
        }),
      }),
    );
    assert.equal(posted.status, 200);
    const postedBody = (await posted.json()) as { openShifts: Array<{ id: number; date: string; startTime: string }> };
    const open = postedBody.openShifts.find((row) => row.date === today && row.startTime === "10:00");
    assert.equal(Boolean(open), true);

    await sql(
      `insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes)
       values (6, 2, $1, '09:00', '13:00', 'Overlap seed')`,
      [today],
    );

    const claimed = await postWorkforce(
      new Request("http://127.0.0.1/api/schedule/workforce", {
        method: "POST",
        headers: { cookie: employeeCookie, "content-type": "application/json" },
        body: JSON.stringify({ action: "claim", openShiftId: open!.id }),
      }),
    );
    assert.equal(claimed.status, 200);
    const claimBody = (await claimed.json()) as { status: string; violations: string[] };
    assert.equal(claimBody.status, "pending_review");
    assert.equal(claimBody.violations.some((item) => /overlap/i.test(item)), true);

    const board = await getBoard(new Request("http://127.0.0.1/api/shift-board", { headers: { cookie: employeeCookie } }));
    const boardBody = (await board.json()) as { reviews: Array<{ violations: string[] }> };
    assert.equal(boardBody.reviews.some((review) => review.violations.some((item) => /overlap/i.test(item))), true);

    const blocked = await getWorkforce(
      new Request(`http://127.0.0.1/api/schedule/workforce?week=${today}`, { headers: { cookie: employeeCookie } }),
    );
    assert.equal(blocked.status, 403);
  });
});
