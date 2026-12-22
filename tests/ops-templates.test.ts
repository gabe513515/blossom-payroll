import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET as getMaintenance, POST as postMaintenance } from "../src/app/api/templates/maintenance/route";
import { PATCH as patchMaintenance } from "../src/app/api/templates/maintenance/[id]/route";
import { middleware } from "../src/middleware";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { csvCell, toCsv } from "../src/lib/ops-csv";
import {
  maintenanceDueStatus,
  nextDueFromService,
  resolveNextDue,
} from "../src/lib/ops-maintenance";
import { listMaintenanceAssets } from "../src/lib/ops-maintenance-store";
import { binChartTemplateCsv, templateCsv } from "../src/lib/ops-templates";
import { createSessionCookie } from "../src/lib/session";

async function paidCompany(label: string) {
  const email = `${label}-${Date.now()}@example.com`;
  const { account } = await createPasswordAccount({
    name: "Templates Owner",
    email,
    password: "correct-horse-battery",
    termsAccepted: true,
  });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  const company = await createCompany(`${label} ${Date.now()}`, accountSub(account), email, "self", "restaurant", "weekly");
  await sql("update companies set subscription_status = 'active', billing_exempt = true, tax_state = 'TX' where id = $1", [company.id]);
  const cookie = (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name: account.name,
      emailVerified: true,
    })
  ).split(";")[0];
  return { companyId: company.id, cookie, email, name: company.name };
}

async function addEmployee(companyId: number, first: string, role: "employee" | "manager", email: string) {
  const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [companyId]))[0];
  const inserted = await sql<{ id: number }>(
    `insert into employees
      (company_id, first_name, last_name, role, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
     values ($1, $2, 'Lee', 'Associate', $3, 20, 0.18, 0, 'weekly', 'staff', $4, '432-555-0100', $5, '2026-12-01', 'active')
     returning id`,
    [companyId, first, department.id, role, email],
  );
  return inserted[0].id;
}

async function employeeCookie(email: string, name: string) {
  const { account } = await createPasswordAccount({ name, email, password: "correct-horse-battery", termsAccepted: true });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  return (
    await createSessionCookie(new Request("http://127.0.0.1/"), {
      sub: accountSub(account),
      email,
      name,
      emailVerified: true,
    })
  ).split(";")[0];
}

describe("preventive maintenance due dates", () => {
  it("computes next due dates from each frequency, including month-end clamp", () => {
    assert.equal(nextDueFromService("2026-12-22", "daily"), "2026-12-23");
    assert.equal(nextDueFromService("2026-12-22", "weekly"), "2026-12-29");
    assert.equal(nextDueFromService("2026-01-31", "monthly"), "2026-02-28");
    assert.equal(nextDueFromService("2026-11-30", "quarterly"), "2027-02-28");
    assert.equal(nextDueFromService("2024-02-29", "annual"), "2025-02-28");
    assert.equal(resolveNextDue({ lastServiced: "2026-12-01", nextDue: "", frequency: "weekly" }), "2026-12-08");
    assert.equal(resolveNextDue({ lastServiced: "2026-12-01", nextDue: "2026-12-20", frequency: "weekly" }), "2026-12-20");
  });

  it("flags overdue, due-soon, on-track, and unscheduled items", () => {
    assert.equal(maintenanceDueStatus("2026-12-21", "2026-12-22"), "overdue");
    assert.equal(maintenanceDueStatus("2026-12-22", "2026-12-22"), "due_soon");
    assert.equal(maintenanceDueStatus("2026-12-29", "2026-12-22"), "due_soon");
    assert.equal(maintenanceDueStatus("2026-12-30", "2026-12-22"), "ok");
    assert.equal(maintenanceDueStatus("", "2026-12-22"), "unscheduled");
  });
});

describe("CSV generation and escaping", () => {
  it("quotes commas, quotes, and newlines so Excel and Sheets stay aligned", () => {
    assert.equal(csvCell("plain"), "plain");
    assert.equal(csvCell('Walk-in, cooler'), '"Walk-in, cooler"');
    assert.equal(csvCell('He said "ok"'), '"He said ""ok"""');
    assert.equal(csvCell("line\nbreak"), '"line\nbreak"');
    const csv = toCsv(["Item", "Notes"], [["Fryer, left", 'Needs "deep" clean']]);
    assert.equal(csv, 'Item,Notes\n"Fryer, left","Needs ""deep"" clean"');
  });

  it("puts the company name on blank template CSV files", () => {
    const csv = binChartTemplateCsv("Rivera Kitchen");
    assert.match(csv, /Company,Template/);
    assert.match(csv, /Rivera Kitchen,Hourly Bin Chart & Prep Par Template/);
    assert.match(csv, /5 AM/);
    assert.match(csv, /10 PM/);
    assert.match(templateCsv("inventory", "Rivera Kitchen"), /Weekly Inventory Count & Reorder Sheet/);
  });
});

describe("maintenance route authorization and tenant scope", () => {
  it("returns 401 when signed out", async () => {
    const previous = process.env.CURSOR_APP_ID;
    process.env.CURSOR_APP_ID = "ops-templates-test";
    try {
      const gated = middleware(new NextRequest("http://127.0.0.1/api/templates/maintenance"));
      assert.equal(gated.status, 401);
    } finally {
      if (previous == null) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previous;
    }
  });

  it("returns 403 for employees and cashiers, and 200 for managers", async () => {
    const owner = await paidCompany("tmpl-auth");
    const employeeEmail = `crew-${Date.now()}@example.com`;
    const managerEmail = `lead-${Date.now()}@example.com`;
    await addEmployee(owner.companyId, "Casey", "employee", employeeEmail);
    await addEmployee(owner.companyId, "Morgan", "manager", managerEmail);
    await sql("update employees set pos_cashier = true where company_id = $1 and lower(email) = $2", [
      owner.companyId,
      employeeEmail,
    ]);

    const employee = await getMaintenance(
      new Request("http://127.0.0.1/api/templates/maintenance", {
        headers: { cookie: await employeeCookie(employeeEmail, "Casey Lee") },
      }),
    );
    assert.equal(employee.status, 403);

    const manager = await getMaintenance(
      new Request("http://127.0.0.1/api/templates/maintenance", {
        headers: { cookie: await employeeCookie(managerEmail, "Morgan Lee") },
      }),
    );
    assert.equal(manager.status, 200);

    const admin = await getMaintenance(
      new Request("http://127.0.0.1/api/templates/maintenance", { headers: { cookie: owner.cookie } }),
    );
    assert.equal(admin.status, 200);
  });

  it("keeps maintenance items inside the paying company and updates next due after service", async () => {
    const kitchen = await paidCompany("tmpl-a");
    const other = await paidCompany("tmpl-b");
    const created = await postMaintenance(
      new Request("http://127.0.0.1/api/templates/maintenance", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: kitchen.cookie },
        body: JSON.stringify({
          equipmentName: "Fryer 1",
          serialLocation: "Line, left",
          frequency: "weekly",
          lastServiced: "2026-12-15",
          technicianNotes: 'Filter "hot"',
        }),
      }),
    );
    assert.equal(created.status, 200);
    const body = (await created.json()) as { asset: { id: number; nextDue: string; companyId: number } };
    assert.equal(body.asset.nextDue, "2026-12-22");
    assert.equal(body.asset.companyId, kitchen.companyId);

    const otherList = await listMaintenanceAssets(other.companyId, "2026-12-22");
    assert.equal(otherList.length, 0);

    const stolen = await patchMaintenance(
      new Request(`http://127.0.0.1/api/templates/maintenance/${body.asset.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: other.cookie },
        body: JSON.stringify({ markServiced: true, lastServiced: "2026-12-22" }),
      }),
      { params: Promise.resolve({ id: String(body.asset.id) }) },
    );
    assert.equal(stolen.status, 404);

    const serviced = await patchMaintenance(
      new Request(`http://127.0.0.1/api/templates/maintenance/${body.asset.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: kitchen.cookie },
        body: JSON.stringify({ markServiced: true, lastServiced: "2026-12-22" }),
      }),
      { params: Promise.resolve({ id: String(body.asset.id) }) },
    );
    assert.equal(serviced.status, 200);
    const updated = (await serviced.json()) as { asset: { lastServiced: string; nextDue: string } };
    assert.equal(updated.asset.lastServiced, "2026-12-22");
    assert.equal(updated.asset.nextDue, "2026-12-29");

    const csv = await getMaintenance(
      new Request("http://127.0.0.1/api/templates/maintenance?export=csv", { headers: { cookie: kitchen.cookie } }),
    );
    assert.equal(csv.status, 200);
    const text = await csv.text();
    assert.match(text, /Fryer 1/);
    assert.match(text, /"Line, left"/);
  });
});
