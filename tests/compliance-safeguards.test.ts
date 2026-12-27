import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { POST as addTimesheet } from "../src/app/api/timesheets/route";
import { PATCH as patchTimesheet, DELETE as deleteTimesheet } from "../src/app/api/timesheets/[id]/route";
import { POST as markDay } from "../src/app/api/maintenance/day/route";
import { GET as getAttestation, POST as postAttestation } from "../src/app/api/timesheet-attestation/route";
import { POST as runPayroll } from "../src/app/api/payroll/run/route";
import { POST as declineAction } from "../src/app/api/corrective-actions/[id]/decline/route";
import { GET as getLegal } from "../src/app/api/legal-acceptance/route";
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

describe("compliance and legal safeguards", () => {
  it("requires an edit reason and writes an append-only punch audit", async () => {
    const cookie = await cookieFor("dev@example.com", "Dev Viewer");
    const missing = await addTimesheet(
      new Request("http://127.0.0.1/api/timesheets", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          employeeId: 5,
          workDate: "2026-12-26",
          clockIn: "10:00",
          clockOut: "14:00",
          breakMinutes: 0,
        }),
      }),
    );
    assert.equal(missing.status, 400);

    const created = await addTimesheet(
      new Request("http://127.0.0.1/api/timesheets", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          employeeId: 5,
          workDate: "2026-12-26",
          clockIn: "10:00",
          clockOut: "14:00",
          breakMinutes: 0,
          editReason: "Missed clock-in recovered from the floor log",
        }),
      }),
    );
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { timesheet: { id: number } };
    const id = createdBody.timesheet.id;

    const edited = await patchTimesheet(
      new Request(`http://127.0.0.1/api/timesheets/${id}`, {
        method: "PATCH",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ clockIn: "10:15", clockOut: "14:00", breakMinutes: 0, editReason: "Corrected late clock-in" }),
      }),
      { params: Promise.resolve({ id: String(id) }) },
    );
    assert.equal(edited.status, 200);

    const absent = await markDay(
      new Request("http://127.0.0.1/api/maintenance/day", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ employeeId: 5, workDate: "2026-12-26", absent: true }),
      }),
    );
    assert.equal(absent.status, 400);

    const marked = await markDay(
      new Request("http://127.0.0.1/api/maintenance/day", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          employeeId: 5,
          workDate: "2026-12-26",
          absent: true,
          editReason: "Called out sick",
        }),
      }),
    );
    assert.equal(marked.status, 200);

    const removed = await deleteTimesheet(
      new Request(`http://127.0.0.1/api/timesheets/${id}`, {
        method: "DELETE",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ editReason: "Duplicate punch entered in error" }),
      }),
      { params: Promise.resolve({ id: String(id) }) },
    );
    assert.equal(removed.status, 200);

    const audit = await sql<{ action: string; edit_reason: string; actor_name: string }>(
      "select action, edit_reason, actor_name from punch_edit_audit where employee_id = 5 order by id",
    );
    assert.equal(audit.some((row) => row.action === "add" && row.edit_reason.includes("floor log")), true);
    assert.equal(audit.some((row) => row.action === "edit"), true);
    assert.equal(audit.some((row) => row.action === "absent"), true);
    assert.equal(audit.some((row) => row.action === "delete"), true);
    assert.equal(audit.every((row) => row.actor_name === "Dev Viewer"), true);
  });

  it("records a pay-period timesheet attestation", async () => {
    const email = `amara.attest.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 5 and company_id = 1", [email]);
    const cookie = await cookieFor(email, "Amara Okonkwo");
    const saved = await postAttestation(
      new Request("http://127.0.0.1/api/timesheet-attestation", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ discrepancy: false, note: "" }),
      }),
    );
    assert.equal(saved.status, 200);
    const loaded = await getAttestation(new Request("http://127.0.0.1/api/timesheet-attestation", { headers: { cookie } }));
    const body = (await loaded.json()) as { attestation: { status: string } | null; statement: string };
    assert.equal(body.attestation?.status, "Attested");
    assert.match(body.statement, /accurate and complete/);
  });

  it("requires employer payroll certification before the run API finalizes payroll", async () => {
    const cookie = await cookieFor("dev@example.com", "Dev Viewer");
    const denied = await runPayroll(
      new Request("http://127.0.0.1/api/payroll/run", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ start: "2026-12-07", end: "2026-12-13", frequency: "weekly" }),
      }),
    );
    assert.equal(denied.status, 400);
    const payload = (await denied.json()) as { error: string };
    assert.match(payload.error, /Certification/);
  });

  it("lets a manager record that an employee declined to sign", async () => {
    const cookie = await cookieFor("dev@example.com", "Dev Viewer");
    const action = await sql<{ id: number }>(
      "select id from corrective_actions where company_id = 1 and employee_id = 6 order by id desc limit 1",
    );
    assert.equal(Boolean(action[0]), true);
    const declined = await declineAction(
      new Request(`http://127.0.0.1/api/corrective-actions/${action[0].id}/decline`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ witnessNote: "Witnessed by Elena Vasquez" }),
      }),
      { params: Promise.resolve({ id: String(action[0].id) }) },
    );
    assert.equal(declined.status, 200);
    const row = await sql<{ declined_witness_note: string }>(
      "select declined_witness_note from corrective_actions where id = $1",
      [action[0].id],
    );
    assert.equal(row[0]?.declined_witness_note, "Witnessed by Elena Vasquez");
  });

  it("logs terms and privacy acceptance and exposes the compliance screens", async () => {
    const cookie = await cookieFor("dev@example.com", "Dev Viewer");
    const legal = await getLegal(new Request("http://127.0.0.1/api/legal-acceptance?company=1", { headers: { cookie } }));
    assert.equal(legal.status, 200);
    const body = (await legal.json()) as { terms: { version: string } | null; company: unknown[] };
    assert.equal(body.terms?.version, "2026-12-27-v5");
    assert.equal(Array.isArray(body.company), true);

    const clock = await read("src/components/ClockDesk.tsx");
    const pay = await read("src/app/my-pay/page.tsx");
    const maintenance = await read("src/app/maintenance/page.tsx");
    const payroll = await read("src/app/payroll/page.tsx");
    const security = await read("src/app/security/page.tsx");
    const terms = await read("src/app/terms/page.tsx");
    assert.match(clock, /TimesheetAttestation/);
    assert.match(pay, /Timesheet Attestation/);
    assert.match(maintenance, /Edit Reason/);
    assert.match(maintenance, /Export punch edit audit/);
    assert.match(payroll, /Employer Payroll Certification/);
    assert.match(payroll, /Employer Responsibility Notice|EMPLOYER_RESPONSIBILITY_NOTICE/);
    assert.match(security, /Legal acceptance/);
    assert.match(terms, /reviewed by counsel/);
    assert.equal(/Workforce/.test(maintenance + payroll + clock), false);
  });
});
