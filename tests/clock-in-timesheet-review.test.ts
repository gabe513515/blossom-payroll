import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { POST as punchRoute } from "../src/app/api/punches/route";
import { GET as getReview } from "../src/app/api/punches/timesheet-review/route";
import { GET as getMaintenance } from "../src/app/api/maintenance/route";
import { accountSub, createPasswordAccount, passwordAccountByEmail } from "../src/lib/accounts";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

const read = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

async function cookieFor(email: string, name: string) {
  const existing = await passwordAccountByEmail(email);
  const account =
    existing ??
    (
      await createPasswordAccount({
        name,
        email,
        password: "correct-horse-battery",
        termsAccepted: true,
      })
    ).account;
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const setCookie = await createSessionCookie(new Request("http://127.0.0.1/"), {
    sub: accountSub(account),
    email: email.toLowerCase(),
    name,
    emailVerified: true,
  });
  return setCookie.split(";")[0];
}

describe("clock-in timesheet approve and deny", () => {
  it("rejects a clock-in without a review and a denial without a reason", async () => {
    const email = `amara.review.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1, status = 'active' where id = 5 and company_id = 1", [email]);
    const cookie = await cookieFor(email, "Amara Okonkwo");

    const review = await getReview(new Request("http://127.0.0.1/api/punches/timesheet-review", { headers: { cookie } }));
    assert.equal(review.status, 200);
    const payload = (await review.json()) as { payPeriod: { start: string; end: string }; hours: number };
    assert.equal(Boolean(payload.payPeriod.start && payload.payPeriod.end), true);

    const missing = await punchRoute(
      new Request("http://127.0.0.1/api/punches", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ punchType: "clock_in" }),
      }),
    );
    assert.equal(missing.status, 400);

    const blankDenial = await punchRoute(
      new Request("http://127.0.0.1/api/punches", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ punchType: "clock_in", timesheetDecision: "denied", denialReason: "   " }),
      }),
    );
    assert.equal(blankDenial.status, 400);
    const blankBody = (await blankDenial.json()) as { error: string };
    assert.match(blankBody.error, /Reason for Denial/);
  });

  it("records a denial, still clocks the employee in, and flags Timesheet Manager", async () => {
    const email = `jordan.review.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1, status = 'active' where id = 4 and company_id = 1", [email]);
    await sql("delete from time_punches where employee_id = 4");
    await sql(
      `insert into company_timekeeping (company_id, geofence_required)
       values (1, false)
       on conflict (company_id) do update set geofence_required = false`,
    );
    const cookie = await cookieFor(email, "Jordan Hale");
    const denied = await punchRoute(
      new Request("http://127.0.0.1/api/punches", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          punchType: "clock_in",
          timesheetDecision: "denied",
          denialReason: "Tuesday meal punch is missing",
        }),
      }),
    );
    assert.equal(denied.status, 201, await denied.clone().text());
    const body = (await denied.json()) as { timesheetReview: { status: string; denialReason: string; employeeId: number } };
    assert.equal(body.timesheetReview.status, "denied");
    assert.equal(body.timesheetReview.denialReason, "Tuesday meal punch is missing");
    assert.equal(body.timesheetReview.employeeId, 4);

    const stored = await sql<{ status: string; denial_reason: string }>(
      "select status, denial_reason from timesheet_clock_reviews where employee_id = 4 order by id desc limit 1",
    );
    assert.equal(stored[0]?.status, "denied");
    assert.equal(stored[0]?.denial_reason, "Tuesday meal punch is missing");

    const manager = await cookieFor("dev@example.com", "Dev Viewer");
    const desk = await getMaintenance(new Request("http://127.0.0.1/api/maintenance", { headers: { cookie: manager } }));
    assert.equal(desk.status, 200);
    const deskBody = (await desk.json()) as {
      team: Array<{ id: number; exceptions: string[]; denialReason: string }>;
    };
    const row = deskBody.team.find((item) => item.id === 4);
    assert.equal(row?.exceptions.includes("Employee Denied Timesheet"), true);
    assert.equal(row?.denialReason, "Tuesday meal punch is missing");
  });

  it("opens the approve and deny prompt from the green Clock In button", async () => {
    const desk = await read("src/components/ClockDesk.tsx");
    const panel = await read("src/components/ClockPanel.tsx");
    const modal = await read("src/components/ClockInTimesheetReview.tsx");
    assert.match(desk, /ClockInTimesheetReview/);
    assert.match(panel, /ClockInTimesheetReview/);
    assert.match(modal, /Approve Timesheet/);
    assert.match(modal, /Deny Timesheet/);
    assert.match(modal, /Reason for Denial/);
    assert.match(modal, /reason.trim\(\) === \"\"/);
  });
});
