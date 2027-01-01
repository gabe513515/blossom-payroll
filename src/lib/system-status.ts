import { sql } from "./db";
import { mailConfigured } from "./mail";
import { computeAuditChainHash } from "./security-readiness";
import { calculatePayrollTax } from "./tax";
import { BLOCKED_SCANNER_AGENTS, BLOCKED_SENSITIVE_PATHS } from "./waf";

export type ServiceCheckItem = {
  id: "web_app" | "database" | "payroll_engine" | "firewall" | "email_config";
  label: string;
  status: "operational" | "degraded" | "not_configured";
  detail: string;
  latencyMs?: number;
};

export type SystemStatusHistoryRow = {
  id: number;
  overallStatus: string;
  webOk: boolean;
  dbOk: boolean;
  dbLatencyMs: number;
  payrollEngineOk: boolean;
  firewallOk: boolean;
  emailConfigured: boolean;
  checkedAt: string;
};

export type LiveSystemStatusReport = {
  checkedAt: string;
  overallStatus: "operational" | "degraded";
  checks: ServiceCheckItem[];
  history: SystemStatusHistoryRow[];
};

export type BackupAndIntegrityReport = {
  checkedAt: string;
  ok: boolean;
  database: {
    connected: boolean;
    latencyMs: number;
    error?: string;
  };
  rowCounts: {
    companies: number;
    employees: number;
    timesheets: number;
    payRuns: number;
    payStubs: number;
    auditLog: number;
    schemaMigrations: number;
  };
  auditChain: {
    totalEntries: number;
    latestEntryAt: string | null;
    monotonicIdsVerified: boolean;
    sha256ChainHash: string;
  };
};

export async function runLiveSystemChecks(options?: {
  recordHistory?: boolean;
}): Promise<LiveSystemStatusReport> {
  const checkedAt = new Date().toISOString();

  // 1. Web app runtime check
  const webCheck: ServiceCheckItem = {
    id: "web_app",
    label: "Web Application",
    status: "operational",
    detail: `Next.js server responding (Node ${process.version}, uptime ${Math.floor(process.uptime())}s).`,
  };

  // 2. Database connectivity + latency
  let dbOk = false;
  let dbLatencyMs = 0;
  let dbDetail = "Database unreachable.";
  const dbStart = Date.now();
  try {
    await sql("select 1 as ok");
    dbLatencyMs = Math.max(0, Date.now() - dbStart);
    dbOk = true;
    dbDetail = `Connected and responding in ${dbLatencyMs} ms.`;
  } catch (error) {
    dbLatencyMs = Math.max(0, Date.now() - dbStart);
    dbDetail = error instanceof Error ? `Connection error: ${error.message.slice(0, 120)}` : "Connection failed.";
  }
  const dbCheck: ServiceCheckItem = {
    id: "database",
    label: "Database",
    status: dbOk ? "operational" : "degraded",
    detail: dbDetail,
    latencyMs: dbLatencyMs,
  };

  // 3. Payroll engine real calculation smoke check (2027 tax year)
  let payrollOk = false;
  let payrollDetail = "Payroll tax engine check failed.";
  try {
    const sample = calculatePayrollTax({
      taxableWages: 2000,
      payFrequency: "biweekly",
      filingStatus: "single",
      state: "TX",
      ytdSocialSecurityWages: 0,
      ytdMedicareWages: 0,
      taxYear: 2027,
    });
    payrollOk =
      Number.isFinite(sample.federal) &&
      Number.isFinite(sample.socialSecurity) &&
      Number.isFinite(sample.medicare) &&
      sample.federal >= 0 &&
      sample.socialSecurity > 0 &&
      sample.medicare > 0;
    payrollDetail = payrollOk
      ? "2027 federal & FICA tax engine verified with live test calculation."
      : "Payroll engine returned unexpected tax values.";
  } catch (error) {
    payrollDetail = error instanceof Error ? error.message.slice(0, 120) : "Payroll calculation error.";
  }
  const payrollCheck: ServiceCheckItem = {
    id: "payroll_engine",
    label: "Payroll Engine",
    status: payrollOk ? "operational" : "degraded",
    detail: payrollDetail,
  };

  // 4. In-app firewall (WAF) rules check
  const wafPaths = BLOCKED_SENSITIVE_PATHS.length;
  const wafAgents = BLOCKED_SCANNER_AGENTS.length;
  const firewallOk = wafPaths > 0 && wafAgents > 0;
  const firewallCheck: ServiceCheckItem = {
    id: "firewall",
    label: "Origin Firewall (WAF)",
    status: firewallOk ? "operational" : "degraded",
    detail: firewallOk
      ? `Active with ${wafPaths} blocked path rules and ${wafAgents} scanner signatures.`
      : "WAF rule lists are empty.",
  };

  // 5. Email delivery config check
  const emailReady = mailConfigured();
  const emailCheck: ServiceCheckItem = {
    id: "email_config",
    label: "Email Delivery (Resend)",
    status: emailReady ? "operational" : "not_configured",
    detail: emailReady
      ? "Outbound email provider is configured."
      : "RESEND_API_KEY is not configured in this environment; transactional emails are skipped.",
  };

  const overallStatus: "operational" | "degraded" =
    dbOk && payrollOk && firewallOk ? "operational" : "degraded";

  const checks: ServiceCheckItem[] = [webCheck, dbCheck, payrollCheck, firewallCheck, emailCheck];

  if (options?.recordHistory !== false && dbOk) {
    try {
      await sql(
        `insert into system_status_checks
           (overall_status, web_ok, db_ok, db_latency_ms, payroll_engine_ok, firewall_ok, email_configured, details_json)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          overallStatus,
          true,
          dbOk,
          dbLatencyMs,
          payrollOk,
          firewallOk,
          emailReady,
          JSON.stringify(checks),
        ],
      );
    } catch {
      // Do not fail public /status page if history table has not migrated yet.
    }
  }

  let history: SystemStatusHistoryRow[] = [];
  if (dbOk) {
    try {
      const rows = await sql<{
        id: number;
        overall_status: string;
        web_ok: boolean | number;
        db_ok: boolean | number;
        db_latency_ms: number;
        payroll_engine_ok: boolean | number;
        firewall_ok: boolean | number;
        email_configured: boolean | number;
        checked_at: string;
      }>(
        `select id, overall_status, web_ok, db_ok, db_latency_ms, payroll_engine_ok,
                firewall_ok, email_configured, checked_at::text as checked_at
         from system_status_checks
         order by id desc
         limit 15`,
      );
      history = rows.map((r) => ({
        id: Number(r.id),
        overallStatus: r.overall_status,
        webOk: Boolean(r.web_ok),
        dbOk: Boolean(r.db_ok),
        dbLatencyMs: Number(r.db_latency_ms ?? 0),
        payrollEngineOk: Boolean(r.payroll_engine_ok),
        firewallOk: Boolean(r.firewall_ok),
        emailConfigured: Boolean(r.email_configured),
        checkedAt: String(r.checked_at),
      }));
    } catch {
      history = [];
    }
  }

  return {
    checkedAt,
    overallStatus,
    checks,
    history,
  };
}

async function safeCount(table: string): Promise<number> {
  const rows = await sql<{ cnt: string | number }>(`select count(*) as cnt from ${table}`);
  return Number(rows[0]?.cnt ?? 0);
}

export async function runBackupAndIntegrityCheck(): Promise<BackupAndIntegrityReport> {
  const checkedAt = new Date().toISOString();
  const dbStart = Date.now();
  try {
    await sql("select 1 as ok");
  } catch (error) {
    return {
      checkedAt,
      ok: false,
      database: {
        connected: false,
        latencyMs: Math.max(0, Date.now() - dbStart),
        error: error instanceof Error ? error.message.slice(0, 180) : "Database unavailable.",
      },
      rowCounts: {
        companies: 0,
        employees: 0,
        timesheets: 0,
        payRuns: 0,
        payStubs: 0,
        auditLog: 0,
        schemaMigrations: 0,
      },
      auditChain: {
        totalEntries: 0,
        latestEntryAt: null,
        monotonicIdsVerified: false,
        sha256ChainHash: "",
      },
    };
  }
  const latencyMs = Math.max(0, Date.now() - dbStart);

  const [companies, employees, timesheets, payRuns, payStubs, auditLog, schemaMigrations] =
    await Promise.all([
      safeCount("companies"),
      safeCount("employees"),
      safeCount("timesheets"),
      safeCount("pay_runs"),
      safeCount("pay_stubs"),
      safeCount("audit_log"),
      safeCount("schema_migrations"),
    ]);

  const auditEntries = await sql<{
    id: number;
    actor_email: string;
    action: string;
    entity_type: string;
    entity_id: string;
    created_at: string;
  }>(
    `select id, actor_email, action, entity_type, entity_id, created_at::text as created_at
     from audit_log
     order by id asc`,
  );

  let monotonicIdsVerified = true;
  let lastId = 0;
  for (const entry of auditEntries) {
    const id = Number(entry.id);
    if (id <= lastId) {
      monotonicIdsVerified = false;
      break;
    }
    lastId = id;
  }

  const sha256ChainHash = computeAuditChainHash(
    auditEntries.map((e) => ({
      id: Number(e.id),
      actor_email: e.actor_email,
      action: e.action,
      entity_type: e.entity_type,
      entity_id: e.entity_id,
      created_at: String(e.created_at),
    })),
  );

  const latestEntryAt =
    auditEntries.length > 0 ? String(auditEntries[auditEntries.length - 1].created_at) : null;

  return {
    checkedAt,
    ok: monotonicIdsVerified && schemaMigrations > 0,
    database: {
      connected: true,
      latencyMs,
    },
    rowCounts: {
      companies,
      employees,
      timesheets,
      payRuns,
      payStubs,
      auditLog,
      schemaMigrations,
    },
    auditChain: {
      totalEntries: auditEntries.length,
      latestEntryAt,
      monotonicIdsVerified,
      sha256ChainHash,
    },
  };
}
