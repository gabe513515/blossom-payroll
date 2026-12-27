import { requireManager } from "@/lib/access";
import { recordPayrollApproval, requirePayrollCertification } from "@/lib/compliance";
import { runPayrollForCompany } from "@/lib/payroll-run";
import { requireStepUp } from "@/lib/step-up";
import { writeSecurityEvent } from "@/lib/security-events";
import { asPayFrequency } from "@/lib/pay-schedule";
import { getCompanyProfile } from "@/lib/queries";
import { asRecord, jsonError, payFrequency, requiredDate } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    await requireStepUp(request);
    const body = asRecord(await request.json());
    const start = requiredDate(body.start, "Period start");
    const end = requiredDate(body.end, "Period end");
    const company = await getCompanyProfile(manager.companyId);
    const schedule = asPayFrequency(company.pay_schedule);
    const frequency = body.frequency == null ? schedule : payFrequency(body.frequency);
    const signOffName = requirePayrollCertification(body, manager.name);
    const result = await runPayrollForCompany({
      companyId: manager.companyId,
      start,
      end,
      frequency,
      actorSub: manager.sub,
      actorEmail: manager.email,
    });
    await recordPayrollApproval({
      viewer: manager,
      payRunId: result.runId,
      start,
      end,
      signOffName,
      grossTotal: result.grossTotal,
      netTotal: result.netTotal,
    });
    await writeSecurityEvent({ kind: "payroll_run", actorEmail: manager.email, request, detail: result });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return jsonError(error);
  }
}
