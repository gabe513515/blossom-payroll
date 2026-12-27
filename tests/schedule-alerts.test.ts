import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as getInbox } from "../src/app/api/notifications/route";
import { DELETE as dismissAlert, PATCH as patchAlert } from "../src/app/api/notifications/[id]/route";
import { POST as createShift } from "../src/app/api/shifts/route";
import { DELETE as deleteShift, PATCH as updateShift } from "../src/app/api/shifts/[id]/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { sql } from "../src/lib/db";
import { createSessionCookie } from "../src/lib/session";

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

describe("schedule change alerts", () => {
  it("creates unread employee alerts when a shift is added, edited, and removed", async () => {
    const adminCookie = await cookieFor("dev@example.com", "Dev Viewer");
    const email = `diego.alerts.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 10 and company_id = 1", [email]);
    const employeeCookie = await cookieFor(email, "Diego Alvarez");
    await sql("delete from employee_alerts where employee_id = 10");

    const created = await createShift(
      new Request("http://127.0.0.1/api/shifts", {
        method: "POST",
        headers: { cookie: adminCookie, "content-type": "application/json" },
        body: JSON.stringify({
          employeeId: 10,
          date: "2027-01-08",
          startTime: "09:00",
          endTime: "15:00",
          notes: "Alert test shift",
        }),
      }),
    );
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { shift: { id: number } };

    let inbox = await getInbox(new Request("http://127.0.0.1/api/notifications", { headers: { cookie: employeeCookie } }));
    assert.equal(inbox.status, 200);
    let body = (await inbox.json()) as { unreadCount: number; alerts: Array<{ id: number; subject: string; detail: string; read: boolean; alertType: string }> };
    assert.equal(body.unreadCount >= 1, true);
    assert.equal(body.alerts[0]?.subject, "Employee Schedule Change");
    assert.equal(body.alerts[0]?.alertType, "Alert");
    assert.equal(body.alerts[0]?.read, false);
    assert.match(body.alerts[0]?.detail ?? "", /Shift added/);

    const updated = await updateShift(
      new Request(`http://127.0.0.1/api/shifts/${createdBody.shift.id}`, {
        method: "PATCH",
        headers: { cookie: adminCookie, "content-type": "application/json" },
        body: JSON.stringify({
          employeeId: 10,
          date: "2027-01-08",
          startTime: "10:00",
          endTime: "16:00",
          notes: "Alert test shift",
        }),
      }),
      { params: Promise.resolve({ id: String(createdBody.shift.id) }) },
    );
    assert.equal(updated.status, 200);

    inbox = await getInbox(new Request("http://127.0.0.1/api/notifications", { headers: { cookie: employeeCookie } }));
    body = (await inbox.json()) as typeof body;
    assert.equal(body.alerts.some((alert) => /09:00–15:00 to 2027-01-08 10:00–16:00/.test(alert.detail)), true);

    const removed = await deleteShift(
      new Request(`http://127.0.0.1/api/shifts/${createdBody.shift.id}`, {
        method: "DELETE",
        headers: { cookie: adminCookie },
      }),
      { params: Promise.resolve({ id: String(createdBody.shift.id) }) },
    );
    assert.equal(removed.status, 200);

    inbox = await getInbox(new Request("http://127.0.0.1/api/notifications", { headers: { cookie: employeeCookie } }));
    body = (await inbox.json()) as typeof body;
    assert.equal(body.alerts.some((alert) => /Shift removed/.test(alert.detail)), true);
    const newest = body.alerts[0];
    assert.equal(Boolean(newest), true);

    const marked = await patchAlert(
      new Request(`http://127.0.0.1/api/notifications/${newest!.id}`, {
        method: "PATCH",
        headers: { cookie: employeeCookie, "content-type": "application/json" },
        body: JSON.stringify({ read: true }),
      }),
      { params: Promise.resolve({ id: String(newest!.id) }) },
    );
    assert.equal(marked.status, 200);
    const markedBody = (await marked.json()) as { alerts: Array<{ id: number; read: boolean }> };
    assert.equal(markedBody.alerts.find((alert) => alert.id === newest!.id)?.read, true);

    const dismissed = await dismissAlert(
      new Request(`http://127.0.0.1/api/notifications/${newest!.id}`, {
        method: "DELETE",
        headers: { cookie: employeeCookie },
      }),
      { params: Promise.resolve({ id: String(newest!.id) }) },
    );
    assert.equal(dismissed.status, 200);
    const dismissedBody = (await dismissed.json()) as { alerts: Array<{ id: number }> };
    assert.equal(dismissedBody.alerts.some((alert) => alert.id === newest!.id), false);

    await sql("delete from employee_alerts where employee_id = 10");
  });
});
