import type { Metadata } from "next";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";
import { sql } from "@/lib/db";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "System Status",
  description: "Live status of the Blossom Payroll website and database, and a plain-English summary of how company data is handled.",
  path: "/status",
});

async function databaseUp(): Promise<boolean> {
  try {
    await sql("select 1 as ok");
    return true;
  } catch {
    return false;
  }
}

export default async function StatusPage() {
  const dbUp = await databaseUp();
  const checkedAt = new Date().toLocaleString("en-US", {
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
          <Link href="/trust" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Trust &amp; Compliance
          </Link>
          <Link href="/signin" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            Sign in
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-4xl px-4 pb-10 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">System status</p>
        <h1 className="mt-2 font-display text-4xl text-pine-deep">
          {dbUp ? "All systems operational" : "Database problem detected"}
        </h1>
        <p className="mt-2 text-sm text-muted">Checked {checkedAt} CT. Reload this page for a fresh check.</p>

        <dl className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-3xl border border-line bg-white p-5">
            <dt className="text-sm text-muted">Website</dt>
            <dd className="mt-1 font-display text-2xl text-pine-deep">Operational</dd>
          </div>
          <div className="rounded-3xl border border-line bg-white p-5">
            <dt className="text-sm text-muted">Database</dt>
            <dd className={"mt-1 font-display text-2xl " + (dbUp ? "text-pine-deep" : "text-alert")}>
              {dbUp ? "Connected" : "Unavailable"}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-sm text-muted">
          Machine-readable check:{" "}
          <a href="/api/health" className="text-pine underline">
            /api/health
          </a>
        </p>

        <div className="mt-8 rounded-3xl border border-line bg-white p-5">
          <h2 className="font-display text-2xl text-pine-deep">How your data is handled</h2>
          <ul className="mt-3 grid gap-2 text-sm leading-6 text-muted">
            <li>Traffic to blossompayroll.com uses HTTPS.</li>
            <li>Employee bank account and routing numbers and contractor W-9 tax ID numbers are encrypted before they are stored, and screens show only the last four digits.</li>
            <li>Each company only sees its own employees, payroll, and documents. Access depends on the role you assign.</li>
            <li>Owners can require a second sign-in step (2FA) before payroll is run.</li>
            <li>Payroll runs, settings changes, and exports are recorded in the company audit log.</li>
            <li>Blossom Payroll does not move money. You upload the NACHA .ach file to your own bank or print checks, and you pay taxes through EFTPS.</li>
            <li>You can export your payroll and employee data as CSV files at any time.</li>
          </ul>
          <p className="mt-4 text-sm text-muted">
            Questions or a problem to report? Call{" "}
            <a href="tel:4329945563" className="font-semibold text-pine-deep underline">
              432-994-5563
            </a>
            .
          </p>
        </div>
      </section>
      <PublicFooter />
    </main>
  );
}
