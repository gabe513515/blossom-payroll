import type { Metadata } from "next";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";
import { pageMetadata } from "@/lib/seo";
import { runLiveSystemChecks } from "@/lib/system-status";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "System Status",
  description:
    "Live runtime checks for the Blossom Payroll web app, database, payroll engine, origin firewall, and email configuration, with recorded check history.",
  path: "/status",
});

function statusBadgeClass(status: "operational" | "degraded" | "not_configured") {
  if (status === "operational") return "bg-[#e7f1ff] text-[#1e40af]";
  if (status === "not_configured") return "bg-amber-50 text-amber-800";
  return "bg-red-50 text-red-700";
}

function statusLabel(status: "operational" | "degraded" | "not_configured") {
  if (status === "operational") return "Operational";
  if (status === "not_configured") return "Not configured";
  return "Degraded";
}

export default async function StatusPage() {
  const report = await runLiveSystemChecks({ recordHistory: true });
  const checkedAtLabel = new Date(report.checkedAt).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper">
      <header className="mx-auto flex max-w-4xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="font-display text-2xl text-pine-deep">
          Blossom Payroll
        </Link>
        <nav className="flex flex-wrap gap-2">
          <Link
            href="/trust"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep"
          >
            Trust &amp; Compliance
          </Link>
          <Link
            href="/signin"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-4xl px-4 pb-10 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Live System Status</p>
        <h1 className="mt-2 font-display text-3xl text-pine-deep sm:text-4xl">
          {report.overallStatus === "operational"
            ? "Core systems operational"
            : "One or more core checks degraded"}
        </h1>
        <p className="mt-2 text-sm text-muted">
          Live check completed {checkedAtLabel} CT. Results below come directly from runtime probes—no estimated or
          synthetic uptime percentages are shown.
        </p>

        <dl className="mt-6 grid gap-3 sm:grid-cols-2">
          {report.checks.map((check) => (
            <div key={check.id} className="rounded-3xl border border-line bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-sm font-medium text-pine-deep">{check.label}</dt>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(check.status)}`}
                >
                  {statusLabel(check.status)}
                </span>
              </div>
              <dd className="mt-2 text-sm text-muted">{check.detail}</dd>
            </div>
          ))}
        </dl>

        <section className="mt-8 rounded-3xl border border-line bg-white p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-xl text-pine-deep">Recent Recorded Checks</h2>
              <p className="text-xs text-muted">
                Real database-logged snapshots from recent status checks (newest first).
              </p>
            </div>
            <Link
              href="/trust"
              className="text-sm font-medium text-[#1e40af] underline-offset-4 hover:underline"
            >
              View Trust &amp; Security Overview →
            </Link>
          </div>

          {report.history.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No prior checks recorded yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                    <th className="py-2 pr-3">Checked (UTC)</th>
                    <th className="py-2 pr-3">Overall</th>
                    <th className="py-2 pr-3">DB</th>
                    <th className="py-2 pr-3">Payroll Engine</th>
                    <th className="py-2 pr-3">Firewall</th>
                    <th className="py-2">Email</th>
                  </tr>
                </thead>
                <tbody>
                  {report.history.map((row) => (
                    <tr key={row.id} className="border-b border-line/60">
                      <td className="py-2 pr-3 font-mono text-xs text-muted">
                        {row.checkedAt.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="py-2 pr-3 font-medium text-pine-deep">{row.overallStatus}</td>
                      <td className="py-2 pr-3 text-muted">
                        {row.dbOk ? `OK (${row.dbLatencyMs}ms)` : "Down"}
                      </td>
                      <td className="py-2 pr-3 text-muted">{row.payrollEngineOk ? "OK" : "Error"}</td>
                      <td className="py-2 pr-3 text-muted">{row.firewallOk ? "OK" : "Error"}</td>
                      <td className="py-2 text-muted">{row.emailConfigured ? "Configured" : "Not set"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>

      <PublicFooter />
    </main>
  );
}
