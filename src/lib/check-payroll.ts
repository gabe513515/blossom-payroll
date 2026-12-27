import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { addDays } from "./dates";
import { paydayFor } from "./payroll";
import { asPayFrequency } from "./pay-schedule";
import { HttpError } from "./validate";

/**
 * Check (checkhq.com) embedded payroll integration.
 *
 * Check moves the money (ACH direct deposit debits/credits) and files payroll
 * taxes once a company finishes Check onboarding. Blossom only calls Check when
 * CHECK_API_KEY is configured; nothing here simulates a bank transfer or a tax filing.
 */

export type CheckEnvironment = "sandbox" | "production";

export const CHECK_SANDBOX_BASE_URL = "https://sandbox.checkhq.com";
export const CHECK_PRODUCTION_BASE_URL = "https://api.checkhq.com";

export const CHECK_SETUP_NOTE =
  "Automated direct deposit and automated tax filing through Check are not active yet. Until this panel shows your company connected and approved in Check, pay your team yourself using the bank ACH (.ach) file, a bank transfer, or checks, and file and pay payroll taxes yourself or through your CPA using the worksheets below.";

function envValue(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function isCheckConfigured(): boolean {
  return envValue("CHECK_API_KEY") !== "";
}

/** sandbox unless CHECK_ENV=production (or "live"). Defaults to sandbox whenever a key is set. */
export function checkEnvironment(): CheckEnvironment {
  const value = envValue("CHECK_ENV").toLowerCase();
  return value === "production" || value === "live" ? "production" : "sandbox";
}

export function checkBaseUrl(environment: CheckEnvironment = checkEnvironment()): string {
  return environment === "production" ? CHECK_PRODUCTION_BASE_URL : CHECK_SANDBOX_BASE_URL;
}

export function checkWebhookSecretConfigured(): boolean {
  return envValue("CHECK_WEBHOOK_SECRET") !== "";
}

export class CheckApiError extends HttpError {
  checkStatus: number;
  constructor(status: number, message: string, code?: string) {
    // Surface upstream failures as 502 so callers can tell them apart from local validation errors.
    super(status >= 500 || status === 0 ? 502 : 422, message, code ?? "check_api_error");
    this.checkStatus = status;
  }
}

type FetchLike = typeof fetch;

export type CheckAddress = {
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postal_code: string;
};

export type CheckOnboardStep = { id?: string; name?: string; status?: string } | string;

export type CheckCompany = {
  id: string;
  legal_name?: string | null;
  trade_name?: string | null;
  active?: boolean;
  onboard?: {
    status?: string;
    blocking_steps?: string[];
    remaining_steps?: string[];
    bank_account?: string[];
    setup_parameters?: CheckOnboardStep[];
    filing_authorization?: CheckOnboardStep[];
  } | null;
};

export type CheckWorkplace = { id: string; company: string; name?: string | null };

export type CheckEmployee = {
  id: string;
  company: string;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  onboard?: { status?: string } | null;
};

export type CheckPayroll = {
  id: string;
  company: string;
  status: string;
  period_start?: string;
  period_end?: string;
  payday?: string;
  preview?: { status?: string; started_at?: string } | null;
};

export type CheckList<T> = { next?: string | null; previous?: string | null; results: T[] };

export type CheckCompanyInput = {
  legal_name: string;
  trade_name?: string;
  email?: string;
  pay_frequency?: "weekly" | "biweekly";
  address?: CheckAddress;
};

export type CheckEmployeeInput = {
  company: string;
  first_name?: string;
  last_name: string;
  email?: string;
  start_date?: string;
  workplaces: string[];
  primary_workplace?: string;
};

export type CheckPayrollItemInput = {
  employee: string;
  payment_method?: "direct_deposit" | "manual";
  earnings: Array<{
    type: string;
    workplace: string;
    amount: string;
    hours?: number;
    description?: string;
  }>;
};

export type CheckPayrollInput = {
  company: string;
  period_start: string;
  period_end: string;
  payday: string;
  type?: "regular" | "off_cycle";
  pay_frequency?: "weekly" | "biweekly";
  items?: CheckPayrollItemInput[];
};

export class CheckClient {
  readonly environment: CheckEnvironment;
  readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: { apiKey?: string; environment?: CheckEnvironment; fetchImpl?: FetchLike } = {}) {
    this.apiKey = (options.apiKey ?? envValue("CHECK_API_KEY")).trim();
    this.environment = options.environment ?? checkEnvironment();
    this.baseUrl = checkBaseUrl(this.environment);
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async request<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
    if (this.apiKey === "") {
      throw new HttpError(503, CHECK_SETUP_NOTE, "check_not_configured");
    }
    let response: Response;
    try {
      response = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers: {
          authorization: "Bearer " + this.apiKey,
          accept: "application/json",
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new CheckApiError(0, "Could not reach Check (" + this.environment + "): " + message, "check_unreachable");
    }
    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text.slice(0, 500) };
      }
    }
    if (!response.ok) {
      throw new CheckApiError(response.status, describeCheckError(response.status, data), checkErrorCode(data));
    }
    return data as T;
  }

  createCompany(input: CheckCompanyInput): Promise<CheckCompany> {
    return this.request<CheckCompany>("POST", "/companies", input);
  }

  getCompany(companyId: string): Promise<CheckCompany> {
    return this.request<CheckCompany>("GET", "/companies/" + encodeURIComponent(companyId));
  }

  listWorkplaces(companyId: string): Promise<CheckList<CheckWorkplace>> {
    return this.request<CheckList<CheckWorkplace>>("GET", "/workplaces?company=" + encodeURIComponent(companyId));
  }

  createWorkplace(input: { company: string; name?: string; address: CheckAddress }): Promise<CheckWorkplace> {
    return this.request<CheckWorkplace>("POST", "/workplaces", input);
  }

  createEmployee(input: CheckEmployeeInput): Promise<CheckEmployee> {
    return this.request<CheckEmployee>("POST", "/employees", input);
  }

  updateEmployee(employeeId: string, input: Partial<CheckEmployeeInput>): Promise<CheckEmployee> {
    return this.request<CheckEmployee>("PATCH", "/employees/" + encodeURIComponent(employeeId), input);
  }

  listEmployees(companyId: string): Promise<CheckList<CheckEmployee>> {
    return this.request<CheckList<CheckEmployee>>("GET", "/employees?company=" + encodeURIComponent(companyId));
  }

  createOnboardingLink(
    companyId: string,
    signer: { signer_name: string; signer_title: string; email: string },
  ): Promise<{ url: string }> {
    return this.request<{ url: string }>("POST", "/companies/" + encodeURIComponent(companyId) + "/onboard", signer);
  }

  createPayroll(input: CheckPayrollInput): Promise<CheckPayroll> {
    const query = input.items && input.items.length > 0 ? "?include_items=true" : "";
    return this.request<CheckPayroll>("POST", "/payrolls" + query, input);
  }

  getPayroll(payrollId: string): Promise<CheckPayroll> {
    return this.request<CheckPayroll>("GET", "/payrolls/" + encodeURIComponent(payrollId));
  }

  /** Synchronous preview; Check requires a succeeded preview before approval. */
  previewPayroll(payrollId: string): Promise<CheckPayroll> {
    return this.request<CheckPayroll>("GET", "/payrolls/" + encodeURIComponent(payrollId) + "/preview");
  }

  /** Approves the payroll, which submits it to Check for ACH funding, payment, and tax filing. */
  approvePayroll(payrollId: string): Promise<CheckPayroll> {
    return this.request<CheckPayroll>("POST", "/payrolls/" + encodeURIComponent(payrollId) + "/approve", {});
  }
}

function checkErrorCode(data: unknown): string | undefined {
  if (data && typeof data === "object") {
    const error = (data as { error?: unknown }).error;
    if (error && typeof error === "object" && typeof (error as { type?: unknown }).type === "string") {
      return "check_" + (error as { type: string }).type;
    }
  }
  return undefined;
}

function describeCheckError(status: number, data: unknown): string {
  let detail = "";
  if (data && typeof data === "object") {
    const error = (data as { error?: unknown; detail?: unknown }).error;
    if (typeof error === "string") detail = error;
    else if (error && typeof error === "object") {
      const e = error as { message?: unknown; input_errors?: unknown };
      if (typeof e.message === "string") detail = e.message;
      if (Array.isArray(e.input_errors)) {
        const fields = e.input_errors
          .map((item) => {
            if (!item || typeof item !== "object") return "";
            const row = item as { field?: unknown; message?: unknown };
            return [row.field, row.message].filter((v) => typeof v === "string").join(": ");
          })
          .filter(Boolean);
        if (fields.length > 0) detail = [detail, ...fields].filter(Boolean).join(" - ");
      }
    } else if (typeof (data as { detail?: unknown }).detail === "string") {
      detail = (data as { detail: string }).detail;
    }
  }
  if (status === 401 || status === 403) {
    return "Check rejected the API key (" + status + "). Check CHECK_API_KEY and CHECK_ENV.";
  }
  return "Check returned an error (" + status + ")" + (detail ? ": " + detail : ".");
}

/**
 * Verifies the Check-Signature header: lowercase hex HMAC-SHA256 of the raw
 * request body keyed with the webhook config's key (CHECK_WEBHOOK_SECRET).
 */
export function verifyCheckWebhookSignature(
  rawBody: string,
  signature: string | null | undefined,
  secret: string = envValue("CHECK_WEBHOOK_SECRET"),
): boolean {
  if (!secret || !signature) return false;
  const provided = signature.trim().toLowerCase().replace(/^sha256=/, "");
  if (!/^[0-9a-f]{64}$/.test(provided)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(provided, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function signCheckWebhookBody(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

// ---------------------------------------------------------------------------
// Local status + sync helpers
// ---------------------------------------------------------------------------

export type CheckCompanyStatus = {
  checkCompanyId: string | null;
  onboardingStatus: string;
  bankStatus: string;
  taxStatus: string;
  updatedAt: string | null;
};

type CompanyCheckRow = {
  id: number;
  name: string;
  ein: string | null;
  tax_state: string | null;
  pay_schedule: string | null;
  payday_offset_days: number | string | null;
  check_company_id: string | null;
  check_workplace_id: string | null;
  check_onboarding_status: string | null;
  check_bank_status: string | null;
  check_tax_status: string | null;
  check_updated_at: string | Date | null;
};

async function loadCompanyCheckRow(companyId: number): Promise<CompanyCheckRow> {
  const row = (
    await sql<CompanyCheckRow>(
      "select id, name, ein, tax_state, pay_schedule, payday_offset_days, " +
        "check_company_id, check_workplace_id, check_onboarding_status, check_bank_status, " +
        "check_tax_status, check_updated_at from companies where id = $1",
      [companyId],
    )
  )[0];
  if (!row) throw new HttpError(404, "Company was not found.");
  const { decryptSecret } = await import("./crypto-secret");
  return { ...row, ein: decryptSecret(row.ein ?? "") };
}

function stepStatuses(steps: CheckOnboardStep[] | undefined): string[] {
  if (!Array.isArray(steps)) return [];
  return steps.map((step) => (typeof step === "string" ? "blocking" : (step.status ?? "blocking")));
}

/** Derives Blossom's stored onboarding/bank/tax statuses from a Check company object. */
export function deriveCompanyStatuses(company: CheckCompany): {
  onboardingStatus: string;
  bankStatus: string;
  taxStatus: string;
} {
  const onboard = company.onboard ?? null;
  if (!onboard || !onboard.status) {
    return { onboardingStatus: "not_started", bankStatus: "not_started", taxStatus: "not_started" };
  }
  const blocking = new Set(onboard.blocking_steps ?? []);
  const remaining = new Set(onboard.remaining_steps ?? []);
  const bankStatus =
    blocking.has("bank_account") || remaining.has("bank_account") || (onboard.bank_account ?? []).length > 0
      ? "blocking"
      : "completed";
  const taxSteps = [...stepStatuses(onboard.setup_parameters), ...stepStatuses(onboard.filing_authorization)];
  let taxStatus = "completed";
  if (blocking.has("setup_parameters") || blocking.has("filing_authorization") || taxSteps.includes("blocking")) {
    taxStatus = "blocking";
  } else if (
    remaining.has("setup_parameters") ||
    remaining.has("filing_authorization") ||
    taxSteps.includes("needs_attention")
  ) {
    taxStatus = "needs_attention";
  }
  return { onboardingStatus: onboard.status, bankStatus, taxStatus };
}

export async function saveCompanyStatuses(companyId: number, statuses: ReturnType<typeof deriveCompanyStatuses>) {
  await sql(
    "update companies set check_onboarding_status = $2, check_bank_status = $3, check_tax_status = $4, " +
      "check_updated_at = now() where id = $1",
    [companyId, statuses.onboardingStatus, statuses.bankStatus, statuses.taxStatus],
  );
}

function isoOrNull(value: string | Date | null): string | null {
  if (value == null) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

export async function readCompanyCheckStatus(companyId: number): Promise<CheckCompanyStatus> {
  const row = await loadCompanyCheckRow(companyId);
  return {
    checkCompanyId: row.check_company_id,
    onboardingStatus: row.check_onboarding_status ?? "not_started",
    bankStatus: row.check_bank_status ?? "not_started",
    taxStatus: row.check_tax_status ?? "not_started",
    updatedAt: isoOrNull(row.check_updated_at),
  };
}

export type CheckRunStatus = {
  id: number;
  start: string;
  end: string;
  frequency: string;
  status: string;
  netTotal: number;
  checkPayrollId: string | null;
  checkPayrollStatus: string | null;
};

export async function listCompanyCheckRuns(companyId: number, limit = 12): Promise<CheckRunStatus[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const rows = await sql<{
    id: number;
    period_start: string;
    period_end: string;
    pay_frequency: string;
    status: string;
    net_total: string | number;
    check_payroll_id: string | null;
    check_payroll_status: string | null;
  }>(
    "select id, period_start::text as period_start, period_end::text as period_end, pay_frequency, status, net_total, " +
      "check_payroll_id, check_payroll_status from pay_runs where company_id = $1 " +
      "order by period_end desc, id desc limit " + safeLimit,
    [companyId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    start: String(row.period_start).slice(0, 10),
    end: String(row.period_end).slice(0, 10),
    frequency: row.pay_frequency,
    status: row.status,
    netTotal: Number(row.net_total),
    checkPayrollId: row.check_payroll_id,
    checkPayrollStatus: row.check_payroll_status,
  }));
}

export async function countSyncedEmployees(companyId: number): Promise<{ active: number; synced: number }> {
  const row = (
    await sql<{ active: number | string; synced: number | string }>(
      "select count(*) as active, " +
        "sum(case when check_employee_id is not null and check_employee_id <> '' then 1 else 0 end) as synced " +
        "from employees where company_id = $1 and status = 'active' and worker_type = 'w2'",
      [companyId],
    )
  )[0];
  return { active: Number(row?.active ?? 0), synced: Number(row?.synced ?? 0) };
}

function requireConfigured(): void {
  if (!isCheckConfigured()) throw new HttpError(503, CHECK_SETUP_NOTE, "check_not_configured");
}

/** Parses a single free-text US address ("123 Main St, Austin, TX 78701") when possible. */
export function parseUsAddress(text: string): CheckAddress | null {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const match = cleaned.match(
    /^(.+?),\s*([^,]+?),?\s+([A-Za-z]{2})\s+(\d{5})(?:-\d{4})?(?:,?\s*(?:USA|US|United States))?$/i,
  );
  if (!match) return null;
  return { line1: match[1].trim(), city: match[2].trim(), state: match[3].toUpperCase(), postal_code: match[4] };
}

async function companyWorksiteAddress(companyId: number): Promise<CheckAddress | null> {
  const rows = await sql<{ address: string }>(
    "select address from company_worksites where company_id = $1 order by is_primary desc, id asc",
    [companyId],
  );
  for (const row of rows) {
    const parsed = parseUsAddress(row.address ?? "");
    if (parsed) return parsed;
  }
  return null;
}

async function refreshCompanyFromCheck(client: CheckClient, companyId: number, checkCompanyId: string) {
  const remote = await client.getCompany(checkCompanyId);
  await saveCompanyStatuses(companyId, deriveCompanyStatuses(remote));
  return remote;
}

async function ensureWorkplace(
  client: CheckClient,
  companyId: number,
  checkCompanyId: string,
  storedWorkplaceId: string,
): Promise<string> {
  if (storedWorkplaceId) return storedWorkplaceId;
  const existing = await client.listWorkplaces(checkCompanyId).catch(() => ({ results: [] as CheckWorkplace[] }));
  let workplaceId = existing.results?.[0]?.id ?? "";
  if (!workplaceId) {
    // A workplace is required on every Check earning. Only create one from a real saved address.
    const address = await companyWorksiteAddress(companyId);
    if (address) {
      const workplace = await client.createWorkplace({ company: checkCompanyId, address });
      workplaceId = workplace.id;
    }
  }
  if (workplaceId) {
    await sql("update companies set check_workplace_id = $2 where id = $1", [companyId, workplaceId]);
  }
  return workplaceId;
}

export async function syncEmployeesWithCheck(
  companyId: number,
  checkCompanyId: string,
  workplaceId: string,
  client: CheckClient,
): Promise<{ synced: number; failed: Array<{ employeeId: number; name: string; error: string }> }> {
  const employees = await sql<{
    id: number;
    first_name: string;
    last_name: string;
    email: string;
    hire_date: string | null;
    check_employee_id: string | null;
  }>(
    "select id, first_name, last_name, email, hire_date::text as hire_date, check_employee_id " +
      "from employees where company_id = $1 and status = 'active' and worker_type = 'w2' order by id",
    [companyId],
  );
  let synced = 0;
  const failed: Array<{ employeeId: number; name: string; error: string }> = [];
  for (const employee of employees) {
    const name = (employee.first_name + " " + employee.last_name).trim();
    if (employee.check_employee_id) {
      synced++;
      continue;
    }
    try {
      const hireDate = employee.hire_date ? String(employee.hire_date).slice(0, 10) : "";
      const remote = await client.createEmployee({
        company: checkCompanyId,
        first_name: employee.first_name,
        last_name: employee.last_name || employee.first_name,
        ...(employee.email ? { email: employee.email } : {}),
        ...(/^\d{4}-\d{2}-\d{2}$/.test(hireDate) ? { start_date: hireDate } : {}),
        workplaces: workplaceId ? [workplaceId] : [],
        ...(workplaceId ? { primary_workplace: workplaceId } : {}),
      });
      if (!remote?.id) throw new Error("Check did not return an employee ID.");
      await sql("update employees set check_employee_id = $2 where id = $1 and company_id = $3", [
        employee.id,
        remote.id,
        companyId,
      ]);
      synced++;
    } catch (error) {
      failed.push({ employeeId: employee.id, name, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { synced, failed };
}

export type CheckOnboardResult = {
  checkCompanyId: string;
  created: boolean;
  onboardingUrl: string;
  employeesSynced: number;
  employeesFailed: Array<{ employeeId: number; name: string; error: string }>;
  workplaceReady: boolean;
  status: CheckCompanyStatus;
  environment: CheckEnvironment;
};

export async function onboardCompanyWithCheck(input: {
  companyId: number;
  signerName: string;
  signerEmail: string;
  signerTitle?: string;
  client?: CheckClient;
}): Promise<CheckOnboardResult> {
  requireConfigured();
  const client = input.client ?? new CheckClient();
  const company = await loadCompanyCheckRow(input.companyId);

  let checkCompanyId = company.check_company_id ?? "";
  let created = false;
  if (!checkCompanyId) {
    const address = await companyWorksiteAddress(input.companyId);
    const remote = await client.createCompany({
      legal_name: company.name,
      trade_name: company.name,
      ...(input.signerEmail ? { email: input.signerEmail } : {}),
      pay_frequency: asPayFrequency(company.pay_schedule) === "weekly" ? "weekly" : "biweekly",
      ...(address ? { address } : {}),
    });
    if (!remote?.id) throw new CheckApiError(502, "Check did not return a company ID.");
    checkCompanyId = remote.id;
    created = true;
    await sql("update companies set check_company_id = $2 where id = $1", [input.companyId, checkCompanyId]);
    await saveCompanyStatuses(input.companyId, {
      ...deriveCompanyStatuses(remote),
      onboardingStatus: remote.onboard?.status ?? "blocking",
    });
  }

  const workplaceId = await ensureWorkplace(client, input.companyId, checkCompanyId, company.check_workplace_id ?? "");
  const sync = await syncEmployeesWithCheck(input.companyId, checkCompanyId, workplaceId, client);

  const link = await client.createOnboardingLink(checkCompanyId, {
    signer_name: input.signerName || company.name,
    signer_title: input.signerTitle || "Owner",
    email: input.signerEmail,
  });
  if (!link?.url) throw new CheckApiError(502, "Check did not return an onboarding link.");

  await refreshCompanyFromCheck(client, input.companyId, checkCompanyId).catch(() => undefined);

  return {
    checkCompanyId,
    created,
    onboardingUrl: link.url,
    employeesSynced: sync.synced,
    employeesFailed: sync.failed,
    workplaceReady: workplaceId !== "",
    status: await readCompanyCheckStatus(input.companyId),
    environment: client.environment,
  };
}

function moneyAmount(value: string | number | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export type CheckRunResult = {
  runId: number;
  checkPayrollId: string;
  checkPayrollStatus: string;
  previewStatus: string | null;
  approved: boolean;
  alreadySubmitted: boolean;
  environment: CheckEnvironment;
  note: string;
};

const SUBMITTED_STATUSES = new Set(["pending", "processing", "paid", "partially_paid"]);

export async function submitPayRunToCheck(input: {
  companyId: number;
  runId: number;
  client?: CheckClient;
}): Promise<CheckRunResult> {
  requireConfigured();
  const client = input.client ?? new CheckClient();
  const company = await loadCompanyCheckRow(input.companyId);
  if (!company.check_company_id) {
    throw new HttpError(
      409,
      "Connect this company to Check first (Direct Deposit & Tax Filing → Set up with Check).",
      "check_company_not_linked",
    );
  }

  const run = (
    await sql<{
      id: number;
      period_start: string;
      period_end: string;
      pay_frequency: string;
      check_payroll_id: string | null;
      check_payroll_status: string | null;
    }>(
      "select id, period_start::text as period_start, period_end::text as period_end, pay_frequency, " +
        "check_payroll_id, check_payroll_status from pay_runs where id = $1 and company_id = $2",
      [input.runId, input.companyId],
    )
  )[0];
  if (!run) throw new HttpError(404, "Pay run was not found.");

  if (run.check_payroll_id && SUBMITTED_STATUSES.has(run.check_payroll_status ?? "")) {
    return {
      runId: run.id,
      checkPayrollId: run.check_payroll_id,
      checkPayrollStatus: run.check_payroll_status ?? "",
      previewStatus: null,
      approved: true,
      alreadySubmitted: true,
      environment: client.environment,
      note: "This payroll run was already submitted to Check.",
    };
  }

  // Refresh company onboarding state; production Check blocks payroll until onboarding is complete.
  const remoteCompany = await refreshCompanyFromCheck(client, input.companyId, company.check_company_id);
  const statuses = deriveCompanyStatuses(remoteCompany);
  if (client.environment === "production" && statuses.onboardingStatus !== "completed") {
    throw new HttpError(
      409,
      "Check onboarding is not complete (status: " + statuses.onboardingStatus + "; bank: " + statuses.bankStatus +
        "; tax setup: " + statuses.taxStatus + "). Finish Check onboarding before submitting payroll.",
      "check_onboarding_incomplete",
    );
  }

  const workplaceId = await ensureWorkplace(
    client,
    input.companyId,
    company.check_company_id,
    company.check_workplace_id ?? "",
  );
  if (!workplaceId) {
    throw new HttpError(
      409,
      "Check needs a workplace (work location) before payroll can be submitted. Add it during Check onboarding, then try again.",
      "check_workplace_required",
    );
  }

  type StubRow = {
    employee_id: number;
    first_name: string;
    last_name: string;
    check_employee_id: string | null;
    regular_hours: string | number;
    overtime_hours: string | number;
    regular_pay: string | number;
    overtime_pay: string | number;
    tips: string | number;
    gross_pay: string | number;
  };
  const stubs = await sql<StubRow>(
    "select s.employee_id, e.first_name, e.last_name, e.check_employee_id, " +
      "s.regular_hours, s.overtime_hours, s.regular_pay, s.overtime_pay, s.tips, s.gross_pay " +
      "from pay_stubs s join employees e on e.id = s.employee_id " +
      "where s.pay_run_id = $1 and e.company_id = $2 order by s.employee_id",
    [run.id, input.companyId],
  );
  if (stubs.length === 0) throw new HttpError(400, "This payroll run has no pay stubs.");

  if (stubs.some((stub) => !stub.check_employee_id)) {
    await syncEmployeesWithCheck(input.companyId, company.check_company_id, workplaceId, client);
    const refreshed = await sql<{ employee_id: number; check_employee_id: string | null }>(
      "select s.employee_id, e.check_employee_id from pay_stubs s join employees e on e.id = s.employee_id " +
        "where s.pay_run_id = $1 and e.company_id = $2",
      [run.id, input.companyId],
    );
    const ids = new Map(refreshed.map((row) => [Number(row.employee_id), row.check_employee_id]));
    for (const stub of stubs) stub.check_employee_id = ids.get(Number(stub.employee_id)) ?? stub.check_employee_id;
  }
  const stillMissing = stubs.filter((stub) => !stub.check_employee_id);
  if (stillMissing.length > 0) {
    throw new HttpError(
      409,
      "These employees are not linked to Check yet: " +
        stillMissing.map((stub) => (stub.first_name + " " + stub.last_name).trim()).join(", ") +
        ". Run Check setup again to sync them.",
      "check_employees_not_synced",
    );
  }

  const items: CheckPayrollItemInput[] = stubs
    .map((stub) => {
      const earnings: CheckPayrollItemInput["earnings"] = [];
      const regular = moneyAmount(stub.regular_pay);
      const overtime = moneyAmount(stub.overtime_pay);
      const tips = moneyAmount(stub.tips);
      const gross = moneyAmount(stub.gross_pay);
      if (regular > 0) {
        earnings.push({ type: "hourly", workplace: workplaceId, amount: regular.toFixed(2), hours: moneyAmount(stub.regular_hours) });
      }
      if (overtime > 0) {
        earnings.push({
          type: "overtime",
          workplace: workplaceId,
          amount: overtime.toFixed(2),
          hours: moneyAmount(stub.overtime_hours),
        });
      }
      if (tips > 0) {
        earnings.push({ type: "paycheck_tips", workplace: workplaceId, amount: tips.toFixed(2) });
      }
      const accounted = Math.round((regular + overtime + tips) * 100) / 100;
      const remainder = Math.round((gross - accounted) * 100) / 100;
      if (earnings.length === 0) {
        if (gross > 0) earnings.push({ type: "hourly", workplace: workplaceId, amount: gross.toFixed(2) });
      } else if (Math.abs(remainder) >= 0.01) {
        // Keep Check's gross aligned with the Blossom pay stub (other pay adjustments).
        earnings.push({ type: "hourly", workplace: workplaceId, amount: remainder.toFixed(2), description: "Other pay" });
      }
      return { employee: stub.check_employee_id as string, payment_method: "direct_deposit" as const, earnings };
    })
    .filter((item) => item.earnings.length > 0);
  if (items.length === 0) throw new HttpError(400, "This payroll run has no earnings to submit.");

  const periodStart = String(run.period_start).slice(0, 10);
  const periodEnd = String(run.period_end).slice(0, 10);
  const offset = Number(company.payday_offset_days ?? 5);
  let payday = paydayFor(periodEnd, asPayFrequency(run.pay_frequency), Number.isFinite(offset) ? offset : 5);
  const today = new Date().toISOString().slice(0, 10);
  if (payday < today) payday = addDays(today, 4);

  let checkPayrollId = run.check_payroll_id ?? "";
  if (!checkPayrollId) {
    const createdPayroll = await client.createPayroll({
      company: company.check_company_id,
      period_start: periodStart,
      period_end: periodEnd,
      payday,
      type: "regular",
      pay_frequency: asPayFrequency(run.pay_frequency) === "weekly" ? "weekly" : "biweekly",
      items,
    });
    if (!createdPayroll?.id) throw new CheckApiError(502, "Check did not return a payroll ID.");
    checkPayrollId = createdPayroll.id;
    await sql("update pay_runs set check_payroll_id = $2, check_payroll_status = $3 where id = $1 and company_id = $4", [
      run.id,
      checkPayrollId,
      createdPayroll.status ?? "draft",
      input.companyId,
    ]);
  }

  const preview = await client.previewPayroll(checkPayrollId);
  const previewStatus = preview?.preview?.status ?? null;
  if (previewStatus !== "succeeded") {
    const status = "preview_" + (previewStatus ?? "pending");
    await sql("update pay_runs set check_payroll_status = $2 where id = $1 and company_id = $3", [
      run.id,
      status,
      input.companyId,
    ]);
    return {
      runId: run.id,
      checkPayrollId,
      checkPayrollStatus: status,
      previewStatus,
      approved: false,
      alreadySubmitted: false,
      environment: client.environment,
      note:
        "Check created the payroll but its preview is " + (previewStatus ?? "not finished") +
        ", so it was not approved. No money moves until Check approves the payroll.",
    };
  }

  const approved = await client.approvePayroll(checkPayrollId);
  const status = approved?.status ?? "pending";
  await sql("update pay_runs set check_payroll_status = $2 where id = $1 and company_id = $3", [
    run.id,
    status,
    input.companyId,
  ]);
  return {
    runId: run.id,
    checkPayrollId,
    checkPayrollStatus: status,
    previewStatus,
    approved: true,
    alreadySubmitted: false,
    environment: client.environment,
    note:
      client.environment === "sandbox"
        ? "Submitted to Check sandbox. Sandbox payrolls do not move real money."
        : "Submitted to Check. Check will debit the company bank account, pay employees by direct deposit, and file payroll taxes.",
  };
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

export type CheckWebhookEvent = {
  event?: string;
  data?: Record<string, unknown> | null;
  message?: string;
};

export async function applyCheckWebhookEvent(
  payload: CheckWebhookEvent,
  topic: string,
): Promise<{ handled: boolean; updated: number; kind: string }> {
  const data = payload.data && typeof payload.data === "object" ? payload.data : null;
  const normalizedTopic = topic.toLowerCase();
  if (!data) return { handled: false, updated: 0, kind: normalizedTopic || "ping" };
  const id = typeof data.id === "string" ? data.id : "";

  const looksLikeCompany = normalizedTopic === "company" || (normalizedTopic === "" && id.startsWith("com_"));
  const looksLikePayroll = normalizedTopic === "payroll" || (normalizedTopic === "" && id.startsWith("pay_"));

  if (looksLikeCompany && id) {
    const statuses = deriveCompanyStatuses(data as unknown as CheckCompany);
    // Company "updated" events without an onboard object should not reset stored statuses.
    if (!(data as { onboard?: unknown }).onboard) return { handled: true, updated: 0, kind: "company" };
    const rows = await sql<{ id: number }>(
      "update companies set check_onboarding_status = $2, check_bank_status = $3, check_tax_status = $4, " +
        "check_updated_at = now() where check_company_id = $1 returning id",
      [id, statuses.onboardingStatus, statuses.bankStatus, statuses.taxStatus],
    );
    return { handled: true, updated: rows.length, kind: "company" };
  }

  if (looksLikePayroll && id) {
    const status = typeof data.status === "string" ? data.status : "";
    if (!status) return { handled: true, updated: 0, kind: "payroll" };
    const rows = await sql<{ id: number }>(
      "update pay_runs set check_payroll_status = $2 where check_payroll_id = $1 returning id",
      [id, status],
    );
    return { handled: true, updated: rows.length, kind: "payroll" };
  }

  return { handled: false, updated: 0, kind: normalizedTopic || "unknown" };
}
