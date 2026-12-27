import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { GET as getActions, POST as issueAction } from "../src/app/api/corrective-actions/route";
import { GET as previewAction } from "../src/app/api/corrective-actions/preview/route";
import { POST as acknowledgeAction } from "../src/app/api/corrective-actions/[id]/acknowledge/route";
import { accountSub, createPasswordAccount } from "../src/lib/accounts";
import {
  calculateEscalation,
  OFFENSE_CATALOG,
  offensesForTier,
  replayStanding,
} from "../src/lib/corrective-discipline";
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

async function issue(
  cookie: string,
  body: Record<string, unknown>,
) {
  return issueAction(
    new Request("http://127.0.0.1/api/corrective-actions", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describe("progressive discipline escalation", () => {
  it("accumulates regular write-ups from Level 1 through termination", () => {
    assert.deepEqual(calculateEscalation("level_0", "regular"), { resultingLevel: "level_1", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_1", "regular"), { resultingLevel: "level_2", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_2", "regular"), { resultingLevel: "level_3", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_3", "regular"), { resultingLevel: "terminated", willTerminate: true });
  });

  it("jumps moderate write-ups to at least Level 2 and then upward", () => {
    assert.deepEqual(calculateEscalation("level_0", "moderate"), { resultingLevel: "level_2", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_1", "moderate"), { resultingLevel: "level_2", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_2", "moderate"), { resultingLevel: "level_3", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_3", "moderate"), { resultingLevel: "terminated", willTerminate: true });
  });

  it("jumps serious offenses to Level 3 and terminates after Level 3", () => {
    assert.deepEqual(calculateEscalation("level_0", "serious"), { resultingLevel: "level_3", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_1", "serious"), { resultingLevel: "level_3", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_2", "serious"), { resultingLevel: "level_3", willTerminate: false });
    assert.deepEqual(calculateEscalation("level_3", "serious"), { resultingLevel: "terminated", willTerminate: true });
  });

  it("replays only currently active write-ups when computing standing", () => {
    const standing = replayStanding(
      [
        { id: 1, offenseTier: "regular", incidentDate: "2026-01-01", expiresOn: "2026-06-01" },
        { id: 2, offenseTier: "regular", incidentDate: "2026-07-01", expiresOn: "2027-07-01" },
      ],
      "2026-12-27",
    );
    assert.equal(standing, "level_1");
  });
});

describe("offense catalog", () => {
  it("keeps distinct labeled options in each severity tier", () => {
    const regular = offensesForTier("regular").map((option) => option.label);
    const moderate = offensesForTier("moderate").map((option) => option.label);
    const serious = offensesForTier("serious").map((option) => option.label);
    assert.equal(regular.includes("Performance / Work Quality Below Expectations"), true);
    assert.equal(regular.includes("Tardiness / Late Arrival or Early Departure"), true);
    assert.equal(moderate.includes("Failure to Complete Temperature / Food Safety Logs"), true);
    assert.equal(serious.includes("No-Call / No-Show"), true);
    assert.equal(serious.includes("Behavioral / Insubordination or Disrespectful Conduct"), true);
    assert.equal(OFFENSE_CATALOG.filter((option) => option.requiresNote).length, 3);
    assert.equal(new Set(OFFENSE_CATALOG.map((option) => option.code)).size, OFFENSE_CATALOG.length);
  });
});

describe("corrective actions API", () => {
  it("lets a manager issue catalog write-ups, escalate standing, and terminate after Level 3", async () => {
    const managerEmail = `marcus.discipline.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 2 and company_id = 1", [managerEmail]);
    const cookie = await cookieFor(managerEmail, "Marcus Chen");
    const employeeId = 11;
    await sql("delete from corrective_actions where employee_id = $1", [employeeId]);
    await sql(
      "update employees set status = 'active', terminated_at = null, termination_type = '', termination_reason = '' where id = $1",
      [employeeId],
    );

    const first = await issue(cookie, {
      employeeId,
      offenseTier: "regular",
      offenseCode: "regular_tardiness",
      incidentDate: "2026-12-20",
      expiresOn: "2027-12-20",
      notes: "Arrived late for the opening shift.",
    });
    assert.equal(first.status, 201);
    const firstBody = (await first.json()) as { preview: { resultingLevel: string }; desk: { actions: Array<{ reason: string; offenseTier: string }> } };
    assert.equal(firstBody.preview.resultingLevel, "level_1");
    assert.equal(firstBody.desk.actions[0]?.reason, "Tardiness / Late Arrival or Early Departure");
    assert.equal(firstBody.desk.actions[0]?.offenseTier, "regular");

    const mismatch = await issue(cookie, {
      employeeId,
      offenseTier: "regular",
      offenseCode: "serious_no_call",
      incidentDate: "2026-12-21",
      notes: "",
    });
    assert.equal(mismatch.status, 400);

    const other = await issue(cookie, {
      employeeId,
      offenseTier: "moderate",
      offenseCode: "moderate_other",
      incidentDate: "2026-12-21",
      notes: "",
    });
    assert.equal(other.status, 400);

    const moderate = await issue(cookie, {
      employeeId,
      offenseTier: "moderate",
      offenseCode: "moderate_temp_logs",
      incidentDate: "2026-12-21",
      expiresOn: "2027-12-21",
      notes: "Cooler log was blank at close.",
    });
    assert.equal(moderate.status, 201);
    assert.equal(((await moderate.json()) as { preview: { resultingLevel: string } }).preview.resultingLevel, "level_2");

    const serious = await issue(cookie, {
      employeeId,
      offenseTier: "serious",
      offenseCode: "serious_no_call",
      incidentDate: "2026-12-22",
      expiresOn: "2027-12-22",
      notes: "Did not report and did not call.",
    });
    assert.equal(serious.status, 201);
    assert.equal(((await serious.json()) as { preview: { resultingLevel: string } }).preview.resultingLevel, "level_3");

    const preview = await previewAction(
      new Request(`http://127.0.0.1/api/corrective-actions/preview?employeeId=${employeeId}&offenseTier=regular`, {
        headers: { cookie },
      }),
    );
    assert.equal(preview.status, 200);
    assert.equal(((await preview.json()) as { willTerminate: boolean }).willTerminate, true);

    const blocked = await issue(cookie, {
      employeeId,
      offenseTier: "regular",
      offenseCode: "regular_performance",
      incidentDate: "2026-12-23",
      notes: "Quality slipped after Level 3.",
    });
    assert.equal(blocked.status, 400);

    const terminated = await issue(cookie, {
      employeeId,
      offenseTier: "regular",
      offenseCode: "regular_performance",
      incidentDate: "2026-12-23",
      notes: "Quality slipped after Level 3.",
      confirmTermination: true,
    });
    assert.equal(terminated.status, 201);
    const status = await sql<{ status: string }>("select status from employees where id = $1", [employeeId]);
    assert.equal(status[0]?.status, "terminated");

    await sql("delete from corrective_actions where employee_id = $1", [employeeId]);
    await sql(
      "update employees set status = 'active', terminated_at = null, termination_type = '', termination_reason = '' where id = $1",
      [employeeId],
    );
  });

  it("lets an employee view and acknowledge only their own write-ups", async () => {
    const email = `luis.discipline.${Date.now()}@blossompayroll.example`;
    await sql("update employees set email = $1 where id = 6 and company_id = 1", [email]);
    const cookie = await cookieFor(email, "Luis Romero");
    const listed = await getActions(new Request("http://127.0.0.1/api/corrective-actions", { headers: { cookie } }));
    assert.equal(listed.status, 200);
    const body = (await listed.json()) as {
      standing: string;
      actions: Array<{ id: number; reason: string; employeeId: number }>;
    };
    assert.equal(body.standing, "level_1");
    assert.equal(body.actions.every((action) => action.employeeId === 6), true);
    assert.equal(body.actions.some((action) => action.reason.includes("Tardiness")), true);

    const issueDenied = await issue(cookie, {
      employeeId: 5,
      offenseTier: "regular",
      offenseCode: "regular_policy",
      incidentDate: "2026-12-20",
      notes: "",
    });
    assert.equal(issueDenied.status, 403);

    const actionId = body.actions[0]?.id;
    assert.equal(typeof actionId, "number");
    const ack = await acknowledgeAction(
      new Request(`http://127.0.0.1/api/corrective-actions/${actionId}/acknowledge`, {
        method: "POST",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: String(actionId) }) },
    );
    assert.equal(ack.status, 200);
  });

  it("wires the catalog, preview, and My HR table into the manager and employee pages", async () => {
    const managerPage = await read("src/app/corrective-actions/page.tsx");
    const myHr = await read("src/app/my-hr/page.tsx");
    const list = await read("src/components/CorrectiveActionList.tsx");
    const shell = await read("src/components/AppShell.tsx");
    assert.match(managerPage, /offensesForTier/);
    assert.match(managerPage, /Specific offense/);
    assert.match(managerPage, /will result in/);
    assert.match(myHr, /Corrective actions/);
    assert.match(list, /Offense/);
    assert.match(list, /Resulting level/);
    assert.match(shell, /\/corrective-actions/);
  });
});
