import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { POST as signin } from "../src/app/api/auth/signin/route";
import { POST as terminateRoute } from "../src/app/api/employees/[id]/terminate/route";
import { GET as offerLetterRoute } from "../src/app/api/offers/[id]/letter/route";
import { GET as myPayRoute } from "../src/app/api/my-pay/route";
import { POST as ptoRoute } from "../src/app/api/pto/route";
import { POST as punchRoute } from "../src/app/api/punches/route";
import { GET as posStatusRoute } from "../src/app/api/pos/status/route";
import { POST as posSaleRoute } from "../src/app/api/pos/sales/route";
import { GET as kitchenGet, POST as kitchenPost } from "../src/app/api/pos/kitchen/route";
import { GET as zReportRoute } from "../src/app/api/pos/z-report/route";
import { POST as posClockRoute, PUT as posClockPinRoute } from "../src/app/api/pos/clock/route";
import { POST as connectionTokenRoute } from "../src/app/api/pos/terminal/connection-token/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { acceptOffer, createOffer, publicOnboardingState } from "../src/lib/offers";
import { latestMailTo } from "../src/lib/mail-outbox";
import { previewPayroll } from "../src/lib/payroll-data";
import { listJobRoles } from "../src/lib/roles";
import { nextRegularPayday, terminationEmail, texasFinalPayDeadline } from "../src/lib/termination";
import { elapsedMinutesSince, kitchenUrgency } from "../src/lib/pos-kitchen";
import { findItemByBarcodeSku } from "../src/lib/pos-barcode";
import { buildZReportHtml } from "../src/lib/pos-zreport";
import { listPosItems, seedSamplePosItems } from "../src/lib/pos";

const PASSWORD = "correct-horse-battery";

function req(method: string, url: string, body: unknown, cookie: string) {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signInAs(email: string): Promise<{ status: number; cookie: string }> {
  const res = await signin(
    new Request("http://127.0.0.1/api/auth/signin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  );
  return { status: res.status, cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] };
}

async function makeAccount(email: string, name: string) {
  const { account } = await createPasswordAccount({ name, email, password: PASSWORD, termsAccepted: true });
  await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
  return account;
}

async function setup(label: string) {
  const suffix = Date.now() + "-" + Math.random().toString(36).slice(2, 6);
  const ownerEmail = label + "-owner-" + suffix + "@example.com";
  const empEmail = label + "-emp-" + suffix + "@example.com";
  const owner = await makeAccount(ownerEmail, "Owner");
  const company = await createCompany(label + " Co", accountSub(owner), ownerEmail, "self", "restaurant", "weekly");
  await sql(
    "update companies set subscription_status = 'active', billing_exempt = true, pos_addon_active = true, pos_terms_accepted_at = now() where id = $1",
    [company.id],
  );
  const dept = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id]))[0];
  const roles = await listJobRoles(company.id);
  const emp = (
    await sql<{ id: number }>(
      "insert into employees (company_id, first_name, last_name, role, role_id, department_id, pay_rate, phone, email, hire_date, status, app_role, access_level, pay_frequency, pos_cashier) values ($1, 'Casey', 'Nguyen', $2, $3, $4, 15, '432-555-0111', $5, '2026-01-05', 'active', 'employee', 'staff', 'weekly', true) returning id",
      [company.id, roles[0].name, roles[0].id, dept.id, empEmail],
    )
  )[0];
  await makeAccount(empEmail, "Casey Nguyen");
  return {
    company,
    ownerEmail,
    empEmail,
    empId: Number(emp.id),
    deptId: dept.id,
    role: roles[0],
    ownerCookie: (await signInAs(ownerEmail)).cookie,
    empCookie: (await signInAs(empEmail)).cookie,
  };
}

describe("hire to offer letter to onboarding", () => {
  it("creates an offer with at-will language and correct pay frequency, records e-signature, and serves a printable letter", async () => {
    const ctx = await setup("hire");
    const email = "offer-" + Date.now() + "@example.com";
    const created = await createOffer(ctx.company.id, ctx.company.name, "user:test", {
      firstName: "Morgan",
      lastName: "Diaz",
      email,
      roleId: ctx.role.id,
      departmentId: ctx.deptId,
      payRate: 16,
      payFrequency: "semimonthly",
      startDate: "2027-01-04",
    });
    assert.match(created.email.body, /paid semimonthly/);
    assert.match(created.email.body, /at will/);
    assert.match(created.email.html, /at will/);
    const token = created.email.onboardingPath.split("/onboarding/")[1];
    const view = await publicOnboardingState(token);
    assert.match(view.letter, /Employment is at will/);
    const accepted = await acceptOffer(token, "Morgan Diaz");
    assert.ok(accepted.offerSignedAt);

    const letter = await offerLetterRoute(req("GET", "http://127.0.0.1/api/offers/" + created.offer.id + "/letter", undefined, ctx.ownerCookie), {
      params: Promise.resolve({ id: String(created.offer.id) }),
    });
    assert.equal(letter.status, 200);
    const html = await letter.text();
    assert.match(html, /Morgan Diaz/);
    assert.match(html, /Accepted and e-signed by/);
    assert.match(html, /at will/);

    const employee = (await sql<{ id: number; status: string }>("select id, status from employees where company_id = $1 and lower(email) = $2", [ctx.company.id, email]))[0];
    assert.ok(employee, "accepted offer is linked to an employee onboarding record");
  });
});

describe("Texas Payday Law final pay deadlines", () => {
  it("uses 6 calendar days for involuntary discharge and the next regular payday for voluntary resignation", () => {
    const involuntary = texasFinalPayDeadline({ separation: "involuntary", separationDate: "2026-12-24", payFrequency: "weekly" });
    assert.equal(involuntary.deadline, "2026-12-30");
    const voluntary = texasFinalPayDeadline({ separation: "voluntary", separationDate: "2026-12-24", payFrequency: "weekly", paydayOffsetDays: 5 });
    assert.equal(voluntary.deadline, "2026-12-31");
    assert.equal(voluntary.estimated, true);
    assert.equal(nextRegularPayday("2026-12-16", "semimonthly", 5), "2026-12-20");
    assert.equal(nextRegularPayday("2026-12-31", "monthly", 5), "2027-01-05");
    assert.equal(texasFinalPayDeadline({ separation: "other", separationDate: "2026-12-24", payFrequency: "weekly" }).deadline, null);
  });
});

describe("termination notice email", () => {
  it("includes the reason and escapes HTML cleanly", () => {
    const reason = '<script>alert("x")<\/script> & late <b>';
    const mail = terminationEmail({
      companyName: "Blossom <Cafe>",
      firstName: "Casey",
      lastName: "Nguyen",
      separationDate: "2026-12-24",
      separation: "involuntary",
      reason,
      finalPay: texasFinalPayDeadline({ separation: "involuntary", separationDate: "2026-12-24", payFrequency: "weekly" }),
    });
    assert.match(mail.html, /Reason for termination/);
    assert.ok(!mail.html.includes("<script>"));
    assert.match(mail.html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; late &lt;b&gt;/);
    assert.match(mail.html, /Blossom &lt;Cafe&gt;/);
    assert.match(mail.text, /Reason for termination: <script>/);
    assert.match(mail.html, /Involuntary/);
    assert.match(mail.html, /6 calendar days/);
    assert.match(mail.html, /2026-12-30/);
    assert.match(mail.html, /W-2/);
    const voluntary = terminationEmail({
      companyName: "Cafe",
      firstName: "A",
      lastName: "B",
      separationDate: "2026-12-24",
      separation: "voluntary",
      reason: "",
      finalPay: texasFinalPayDeadline({ separation: "voluntary", separationDate: "2026-12-24", payFrequency: "weekly" }),
    });
    assert.match(voluntary.html, /next regular payday/);
    assert.match(voluntary.html, /No reason was recorded/);
  });

  it("terminates, reports emailSent, locks the employee out everywhere, and keeps records", async () => {
    const ctx = await setup("term2");
    await sql("insert into shifts (employee_id, department_id, shift_date, start_time, end_time, notes) values ($1, $2, '2027-01-10', '09:00', '17:00', '')", [ctx.empId, ctx.deptId]);
    await sql("insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips) values ($1, '2026-12-10', '09:00', '17:00', 0, 'approved', '', 0)", [ctx.empId]);

    const res = await terminateRoute(
      req("POST", "http://127.0.0.1/api/employees/" + ctx.empId + "/terminate", {
        terminatedAt: "2026-12-24",
        terminationType: "involuntary",
        terminationReason: "Repeated no-shows",
        includeInFinalPay: true,
      }, ctx.ownerCookie),
      { params: Promise.resolve({ id: String(ctx.empId) }) },
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { emailSent: boolean; finalPay: { deadline: string } ; removedFutureShifts: number };
    assert.equal(typeof body.emailSent, "boolean");
    assert.equal(body.finalPay.deadline, "2026-12-30");
    assert.equal(body.removedFutureShifts, 1);

    const mail = await latestMailTo(ctx.empEmail);
    assert.ok(mail, "termination notice recorded in mail outbox");
    assert.match(mail?.body ?? "", /Reason for termination: Repeated no-shows/);
    assert.match(mail?.body ?? "", /Involuntary/);

    const fresh = await signInAs(ctx.empEmail);
    assert.equal(fresh.status, 200);
    const myPay = await myPayRoute(req("GET", "http://127.0.0.1/api/my-pay", undefined, fresh.cookie));
    assert.equal(myPay.status, 200, "former employee keeps read-only access to own pay records");
    const pto = await ptoRoute(req("POST", "http://127.0.0.1/api/pto", { startDate: "2027-01-02", endDate: "2027-01-02", hours: 8, reason: "x" }, fresh.cookie));
    assert.equal(pto.status, 403, "former employee cannot change portal data");
    const punch = await punchRoute(req("POST", "http://127.0.0.1/api/punches", { punchType: "clock_in" }, fresh.cookie));
    assert.equal(punch.status, 403);
    const pos = await posStatusRoute(req("GET", "http://127.0.0.1/api/pos/status", undefined, fresh.cookie));
    const posBody = (await pos.json()) as { posAccess?: boolean; canUseRegister?: boolean };
    const sale = await posSaleRoute(req("POST", "http://127.0.0.1/api/pos/sales", { lines: [{ itemId: 1, qty: 1 }] }, fresh.cookie));
    assert.equal(sale.status, 403, "terminated cashier cannot ring sales: " + JSON.stringify(posBody));

    const stubs = await sql<{ n: number }>("select count(*) as n from timesheets where employee_id = $1", [ctx.empId]);
    assert.equal(Number(stubs[0].n), 1, "historical timesheets preserved");
  });

  it("still completes termination when the email is turned off", async () => {
    const ctx = await setup("term3");
    const res = await terminateRoute(
      req("POST", "http://127.0.0.1/api/employees/" + ctx.empId + "/terminate", {
        terminatedAt: "2026-12-24",
        terminationType: "voluntary",
        sendTerminationEmail: false,
      }, ctx.ownerCookie),
      { params: Promise.resolve({ id: String(ctx.empId) }) },
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { emailSent: boolean; employee: { status: string }; finalPay: { rule: string } };
    assert.equal(body.emailSent, false);
    assert.equal(body.employee.status, "terminated");
    assert.match(body.finalPay.rule, /next regular payday/);
  });
});

describe("POS order types, kitchen display, Z-report, PIN clock, tips", () => {
  it("tags order types, queues and bumps kitchen tickets, and builds the Z-report", async () => {
    const ctx = await setup("posqsr");
    await seedSamplePosItems(ctx.company.id);
    const items = await listPosItems(ctx.company.id);
    const item = items[0];
    const bad = await posSaleRoute(req("POST", "http://127.0.0.1/api/pos/sales", { lines: [{ itemId: item.id, qty: 1 }], orderType: "buffet" }, ctx.empCookie));
    assert.equal(bad.status, 400);
    const sale = await posSaleRoute(
      req("POST", "http://127.0.0.1/api/pos/sales", { lines: [{ itemId: item.id, qty: 2 }], orderType: "drive_thru", tipCents: 300 }, ctx.empCookie),
    );
    assert.equal(sale.status, 200);
    const saleBody = (await sale.json()) as { sale: { id: number; orderType: string; cashierEmployeeId: number | null } };
    assert.equal(saleBody.sale.orderType, "drive_thru");
    assert.equal(saleBody.sale.cashierEmployeeId, ctx.empId);

    const queue = await kitchenGet(req("GET", "http://127.0.0.1/api/pos/kitchen", undefined, ctx.empCookie));
    assert.equal(queue.status, 200);
    const queueBody = (await queue.json()) as { tickets: Array<{ saleId: number; orderType: string; urgency: string }> };
    assert.equal(queueBody.tickets.length, 1);
    assert.equal(queueBody.tickets[0].orderType, "drive_thru");
    assert.equal(queueBody.tickets[0].urgency, "green");

    const bumped = await kitchenPost(req("POST", "http://127.0.0.1/api/pos/kitchen", { saleId: saleBody.sale.id }, ctx.empCookie));
    assert.equal(bumped.status, 200);
    assert.equal(((await bumped.json()) as { tickets: unknown[] }).tickets.length, 0);

    await sql("insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips) values ($1, $2, '08:00', '12:00', 0, 'approved', '', 0)", [ctx.empId, new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" })]);
    const z = await zReportRoute(req("GET", "http://127.0.0.1/api/pos/z-report", undefined, ctx.ownerCookie));
    assert.equal(z.status, 200);
    const report = ((await z.json()) as { report: { orderCount: number; tipsCents: number; cashSalesCents: number; labor: { timesheetCostCents: number; laborPercentOfNetSales: number | null } } }).report;
    assert.equal(report.orderCount, 1);
    assert.equal(report.tipsCents, 300);
    assert.ok(report.cashSalesCents > 0);
    assert.equal(report.labor.timesheetCostCents, 6000);
    assert.ok(report.labor.laborPercentOfNetSales != null);
    const html = await zReportRoute(req("GET", "http://127.0.0.1/api/pos/z-report?format=html&paper=80mm", undefined, ctx.ownerCookie));
    assert.match(await html.text(), /@page \{ size: 80mm auto; margin: 0; \}/);
    const cashierZ = await zReportRoute(req("GET", "http://127.0.0.1/api/pos/z-report", undefined, ctx.empCookie));
    assert.equal(cashierZ.status, 403);
  });

  it("flows POS tips from a linked cashier into payroll", async () => {
    const ctx = await setup("postips");
    await seedSamplePosItems(ctx.company.id);
    const item = (await listPosItems(ctx.company.id))[0];
    const sale = await posSaleRoute(req("POST", "http://127.0.0.1/api/pos/sales", { lines: [{ itemId: item.id, qty: 1 }], tipCents: 500 }, ctx.empCookie));
    assert.equal(sale.status, 200);
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
    await sql("update pos_sales set created_at = $2 where company_id = $1", [ctx.company.id, "2026-12-09 18:00:00"]);
    await sql("insert into timesheets (employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, tips) values ($1, '2026-12-09', '09:00', '17:00', 0, 'approved', '', 0)", [ctx.empId]);
    void today;
    const preview = await previewPayroll(ctx.company.id, "2026-12-07", "2026-12-13", "weekly");
    const stub = preview.stubs.find((row) => row.employeeId === ctx.empId);
    assert.ok(stub);
    assert.equal(stub?.tips, 5);
  });

  it("lets managers set staff clock PINs and rejects terminated employees at the PIN clock", async () => {
    const ctx = await setup("pospin");
    const setPin = await posClockPinRoute(req("PUT", "http://127.0.0.1/api/pos/clock", { employeeId: ctx.empId, pin: "4321" }, ctx.ownerCookie));
    assert.equal(setPin.status, 200);
    const badPin = await posClockRoute(req("POST", "http://127.0.0.1/api/pos/clock", { pin: "9999" }, ctx.ownerCookie));
    assert.equal(badPin.status, 403);
    const clockIn = await posClockRoute(req("POST", "http://127.0.0.1/api/pos/clock", { pin: "4321" }, ctx.ownerCookie));
    assert.equal(clockIn.status, 200, await clockIn.clone().text());
    assert.equal(((await clockIn.json()) as { punchType: string }).punchType, "clock_in");
    const clockOut = await posClockRoute(req("POST", "http://127.0.0.1/api/pos/clock", { pin: "4321" }, ctx.ownerCookie));
    assert.equal(((await clockOut.json()) as { punchType: string }).punchType, "clock_out");

    const term = await terminateRoute(
      req("POST", "http://127.0.0.1/api/employees/" + ctx.empId + "/terminate", { terminationType: "voluntary", sendTerminationEmail: false }, ctx.ownerCookie),
      { params: Promise.resolve({ id: String(ctx.empId) }) },
    );
    assert.equal(term.status, 200);
    const blocked = await posClockRoute(req("POST", "http://127.0.0.1/api/pos/clock", { pin: "4321" }, ctx.ownerCookie));
    assert.equal(blocked.status, 403);
    assert.match(((await blocked.json()) as { error: string }).error, /terminated/);
  });

  it("keeps terminal endpoints protected and barcode lookup exact", async () => {
    const token = await connectionTokenRoute(req("POST", "http://127.0.0.1/api/pos/terminal/connection-token", {}, ""));
    assert.ok(token.status >= 400, "unauthenticated terminal token request is rejected");
    const ctx = await setup("posterm");
    const notReady = await connectionTokenRoute(req("POST", "http://127.0.0.1/api/pos/terminal/connection-token", {}, ctx.ownerCookie));
    assert.equal(notReady.status, 409);
    assert.equal(kitchenUrgency(2), "green");
    assert.equal(kitchenUrgency(5), "amber");
    assert.equal(kitchenUrgency(10), "red");
    assert.ok(elapsedMinutesSince(new Date(Date.now() - 6 * 60000).toISOString()) >= 5);
    const catalog = [{ id: 1, sku: "ABC-1", name: "Tea" }, { id: 2, sku: "OLD", name: "Old", archived: true }];
    assert.equal(findItemByBarcodeSku(catalog, "abc-1")?.id, 1);
    assert.equal(findItemByBarcodeSku(catalog, "OLD"), null);
    assert.match(buildZReportHtml({
      date: "2026-12-24", orderCount: 0, refundedCount: 0, voidedCount: 0, grossSalesCents: 0, discountCents: 0, netSalesCents: 0,
      taxCents: 0, tipsCents: 0, totalCollectedCents: 0, cashSalesCents: 0, cardSalesCents: 0, cashCount: 0, cardCount: 0, refundedCents: 0,
      byOrderType: [], labor: { timesheetCostCents: 0, openClockCostCents: 0, totalLaborCostCents: 0, laborPercentOfNetSales: null, clockedInNow: 0 },
    }, "Cafe", "letter"), /size: letter/);
  });
});

describe("compliance copy for new hire, termination, and POS files", () => {
  it("keeps the private promo code out of new POS and termination files", () => {
    const files = [
      "src/lib/termination.ts",
      "src/lib/pos-kitchen.ts",
      "src/lib/pos-zreport.ts",
      "src/lib/pos-clock-pin.ts",
      "src/components/PosServicePanels.tsx",
      "src/components/PosDesk.tsx",
      "src/app/directory/page.tsx",
      "src/app/directory/[id]/page.tsx",
    ];
    for (const file of files) {
      const text = readFileSync(path.join(process.cwd(), file), "utf8");
      assert.ok(!text.includes("FIRST" + "MONTH"), "private promo code leaked in " + file);
    }
  });
});
