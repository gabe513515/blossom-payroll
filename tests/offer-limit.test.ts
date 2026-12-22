import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import { createCompany } from "../src/lib/companies";
import { sql } from "../src/lib/db";
import { createOffer } from "../src/lib/offers";
import { listJobRoles } from "../src/lib/roles";

describe("offer employee limits", () => {
  it("blocks a new offer when a Starter company is already at 15 employees", async () => {
    const email = `limit-${Date.now()}@example.com`;
    const { account } = await createPasswordAccount({
      name: "Limit Owner",
      email,
      password: "correct-horse-battery",
      termsAccepted: true,
    });
    await sql("update password_accounts set email_verified = true, company_confirmed = true where id = $1", [account.id]);
    const company = await createCompany(`Limit Co ${Date.now()}`, accountSub(account), email, "self", "office", "biweekly");
    await sql("update companies set subscription_status = 'active', billing_exempt = false, plan_tier = 'starter' where id = $1", [
      company.id,
    ]);
    const department = (await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id]))[0];
    const role = (await listJobRoles(company.id))[0];
    assert.ok(department && role);
    for (let index = 0; index < 15; index += 1) {
      await sql(
        `insert into employees
          (company_id, first_name, last_name, role, role_id, department_id, pay_rate, withholding_rate, retirement_rate, pay_frequency, access_level, app_role, phone, email, hire_date, status)
         values ($1, $2, 'Staff', $3, $4, $5, 15, 0, 0, 'biweekly', 'staff', 'employee', '', $6, '2026-01-01', 'active')`,
        [company.id, `Pat${index}`, role.name, role.id, department.id, `staff-${index}-${Date.now()}@example.com`],
      );
    }
    await assert.rejects(
      () =>
        createOffer(company.id, company.name, "user:test", {
          firstName: "Avery",
          lastName: "Chen",
          email: `offer-${Date.now()}@example.com`,
          roleId: role.id,
          departmentId: department.id,
          payRate: 18,
          startDate: "2026-12-28",
        }),
      /includes up to 15 employees/,
    );
  });
});
