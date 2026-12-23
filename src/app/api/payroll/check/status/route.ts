import { requireManager, viewerJson } from "@/lib/access";
import {
  CHECK_SETUP_NOTE,
  CheckClient,
  checkEnvironment,
  checkWebhookSecretConfigured,
  countSyncedEmployees,
  deriveCompanyStatuses,
  isCheckConfigured,
  listCompanyCheckRuns,
  readCompanyCheckStatus,
  saveCompanyStatuses,
} from "@/lib/check-payroll";
import { sql } from "@/lib/db";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const manager = await requireManager(request);
    if (manager instanceof Response) return manager;
    const configured = isCheckConfigured();
    let status = await readCompanyCheckStatus(manager.companyId);
    let refreshError = "";

    // When connected, refresh from Check so the panel shows Check's current onboarding state.
    if (configured && status.checkCompanyId) {
      try {
        const remote = await new CheckClient().getCompany(status.checkCompanyId);
        await saveCompanyStatuses(manager.companyId, deriveCompanyStatuses(remote));
        status = await readCompanyCheckStatus(manager.companyId);
      } catch (error) {
        refreshError = error instanceof Error ? error.message : "Could not refresh Check status.";
      }
    }

    const [employees, runs] = await Promise.all([
      countSyncedEmployees(manager.companyId),
      listCompanyCheckRuns(manager.companyId),
    ]);
    const workplace = (
      await sql<{ check_workplace_id: string | null }>("select check_workplace_id from companies where id = $1", [
        manager.companyId,
      ])
    )[0];

    return viewerJson({
      configured,
      environment: configured ? checkEnvironment() : null,
      webhookConfigured: checkWebhookSecretConfigured(),
      setupNote: configured ? "" : CHECK_SETUP_NOTE,
      linked: Boolean(status.checkCompanyId),
      company: status,
      workplaceReady: Boolean(workplace?.check_workplace_id),
      employees,
      runs,
      refreshError,
    });
  } catch (error) {
    return jsonError(error);
  }
}
