import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sql } from "../src/lib/db";
import { latestMailTo } from "../src/lib/mail-outbox";
import {
  acceptOffer,
  createOffer,
  declineOffer,
  hashOnboardingToken,
  publicOnboardingState,
} from "../src/lib/offers";
import { listJobRoles } from "../src/lib/roles";

async function companyFixture() {
  const company = (await sql<{ id: number; name: string }>("select id, name from companies order by id limit 1"))[0];
  assert.ok(company);
  await sql("update companies set subscription_status = 'active', billing_exempt = true, plan_tier = 'scale' where id = $1", [company.id]);
  const roles = await listJobRoles(company.id);
  const departments = await sql<{ id: number }>("select id from departments where company_id = $1 order by id limit 1", [company.id]);
  assert.ok(roles[0] && departments[0]);
  return { company, role: roles[0], departmentId: departments[0].id };
}

function tokenFromMail(body: string, html: string, path: string): string {
  const fromPath = path.split("/onboarding/")[1];
  if (fromPath) return fromPath;
  const match = `${body}\n${html}`.match(/\/onboarding\/([A-Za-z0-9_-]+)/);
  assert.ok(match?.[1], "offer email should contain the secure onboarding link");
  return match[1];
}

describe("offer letter email flow", () => {
  it("sends an offer email with the secure link, then accepts it", async () => {
    const { company, role, departmentId } = await companyFixture();
    const email = `accept-${Date.now()}@example.com`;
    const created = await createOffer(company.id, company.name, "user:test", {
      firstName: "Avery",
      lastName: "Chen",
      email,
      roleId: role.id,
      departmentId,
      payRate: 18,
      startDate: "2026-12-28",
      customMessage: "We are glad to offer you this role.",
    });

    assert.equal(created.email.to, email);
    assert.match(created.email.subject, /offer letter/i);
    assert.match(created.email.body, /https:\/\/blossompayroll.com\/onboarding\//);
    assert.match(created.email.html, /https:\/\/blossompayroll.com\/onboarding\//);
    assert.ok(created.email.status === "preview" || created.email.status === "sent");

    const outbox = await latestMailTo(email);
    assert.ok(outbox);
    assert.equal(outbox?.recipient, email);
    assert.match(outbox?.body ?? "", /\/onboarding\//);
    assert.match(outbox?.html ?? "", /\/onboarding\//);
    assert.match(outbox?.html ?? "", /blossom-logo\.jpg/);
    assert.match(outbox?.html ?? "", /alt="Blossom Payroll logo"/);

    const token = tokenFromMail(created.email.body, created.email.html, created.email.onboardingPath);
    const view = await publicOnboardingState(token);
    assert.equal(view.email, email);
    assert.equal(view.role, role.name);
    assert.equal(view.payRate, 18);
    assert.match(view.letter, /Avery Chen/);
    assert.equal(view.onboardingStatus, "offer_sent");

    const accepted = await acceptOffer(token, "Avery Chen");
    assert.equal(accepted.onboardingStatus, "offer_accepted");
    assert.equal(accepted.offerSignedAt != null, true);

    const stored = (
      await sql<{ status: string; offer_signature: string }>(
        "select status, offer_signature from hire_offers where token_hash = $1",
        [hashOnboardingToken(token)],
      )
    )[0];
    assert.equal(stored.status, "offer_accepted");
    assert.equal(stored.offer_signature, "Avery Chen");

    await assert.rejects(() => acceptOffer(token, "Avery Chen"), /already has a decision/);
    await assert.rejects(() => declineOffer(token, "changed mind"), /already has a decision/);
  });

  it("lets the recipient decline with a reason and blocks a later accept", async () => {
    const { company, role, departmentId } = await companyFixture();
    const email = `decline-${Date.now()}@example.com`;
    const created = await createOffer(company.id, company.name, "user:test", {
      firstName: "Jordan",
      lastName: "Blake",
      email,
      roleId: role.id,
      departmentId,
      payRate: 17,
      startDate: "2026-12-29",
    });
    const token = tokenFromMail(created.email.body, created.email.html, created.email.onboardingPath);
    const view = await publicOnboardingState(token);
    assert.equal(view.firstName, "Jordan");
    assert.match(view.letter, /Jordan Blake/);

    const declined = await declineOffer(token, "Accepted another role");
    assert.equal(declined.onboardingStatus, "offer_declined");
    assert.equal(declined.declineReason, "Accepted another role");

    const stored = (
      await sql<{ status: string; decline_reason: string }>(
        "select status, decline_reason from hire_offers where token_hash = $1",
        [hashOnboardingToken(token)],
      )
    )[0];
    assert.equal(stored.status, "offer_declined");
    assert.equal(stored.decline_reason, "Accepted another role");

    const employee = (
      await sql<{ status: string }>("select status from employees where company_id = $1 and lower(email) = $2", [company.id, email])
    )[0];
    assert.equal(employee.status, "inactive");

    await assert.rejects(() => acceptOffer(token, "Jordan Blake"), /already declined|already has a decision/);
    await assert.rejects(() => declineOffer(token, "again"), /already declined|already has a decision/);
  });

  it("rejects a stale response after the offer token expires", async () => {
    const { company, role, departmentId } = await companyFixture();
    const email = `expire-${Date.now()}@example.com`;
    const created = await createOffer(company.id, company.name, "user:test", {
      firstName: "Riley",
      lastName: "Ng",
      email,
      roleId: role.id,
      departmentId,
      payRate: 16,
      startDate: "2026-12-30",
    });
    const token = tokenFromMail(created.email.body, created.email.html, created.email.onboardingPath);
    await sql("update hire_offers set token_expires_at = $1 where token_hash = $2", [
      "2020-01-01T00:00:00.000Z",
      hashOnboardingToken(token),
    ]);
    await assert.rejects(() => publicOnboardingState(token), /expired/);
    await assert.rejects(() => acceptOffer(token, "Riley Ng"), /expired/);
    await assert.rejects(() => declineOffer(token, "too late"), /expired/);
  });
});
