import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { MidYearHandoff, MigrationRequestForm } from "@/components/MidYearHandoff";
import { PrintChecklistButton } from "@/components/PrintChecklistButton";
import { PublicFooter } from "@/components/PublicFooter";
import { SwitchInTenMinutes } from "@/components/SwitchInTenMinutes";
import { absoluteUrl, organizationJsonLd, pageMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

const TITLE = "Switch to Blossom Payroll Without Missing a Payday";
const DESCRIPTION =
  "Move your team to Blossom Payroll in three steps: export your roster CSV, import it into Directory, and enter year-to-date totals. Free switching help at 432-994-5563.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/switch",
});

const CHECKLIST = [
  "Export your employee roster as a CSV from your current payroll provider.",
  "Download year-to-date payroll reports for each employee if you are switching mid-year.",
  "Confirm your pay schedule (weekly, biweekly, semimonthly, or monthly) and your next payday.",
  "Run your last payroll with your current payroll provider before your first Blossom payroll.",
  "Import the CSV in Directory, check the preview, and invite staff to the Employee Portal.",
  "Enter prior year-to-date totals on each employee profile, then run your first payroll.",
];

export default function SwitchPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: TITLE,
    description: DESCRIPTION,
    url: absoluteUrl("/switch"),
    isPartOf: { "@type": "WebSite", name: "Blossom Payroll", url: SITE_URL },
    publisher: organizationJsonLd(),
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-paper text-pine-deep">
      <JsonLd data={jsonLd} />

      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/blossom-logo.jpg"
              alt="Blossom Payroll logo"
              width={44}
              height={44}
              className="h-11 w-11 rounded-2xl object-cover"
              priority
            />
            <span className="font-display text-xl text-pine-deep">Blossom Payroll</span>
          </Link>
          <nav aria-label="Site" className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Link href="/why-us" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
              Why Us
            </Link>
            <Link href="/calculator" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
              Payroll calculator
            </Link>
            <Link href="/signin" className="inline-flex min-h-11 items-center text-sm font-medium text-pine-deep hover:underline">
              Sign in
            </Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white">
              Add your company
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-10 pt-10 sm:px-6 sm:pt-14">
          <h1 className="max-w-3xl font-display text-4xl leading-tight text-pine-deep sm:text-5xl">
            Switch from your current payroll provider without missing a payday
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg">
            Bring your employee list over as a CSV, check the preview, and run your next payroll in Blossom. Flat monthly
            pricing starts at $49/mo for up to 15 employees, with no setup fees.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white">
              Add Your Company
            </Link>
            <a
              href="tel:4329945563"
              className="inline-flex min-h-12 items-center whitespace-nowrap rounded-full border border-line bg-white px-6 text-sm font-medium text-pine-deep"
            >
              Call 432-994-5563
            </a>
          </div>
        </section>

        <SwitchInTenMinutes id="switch-page-steps" showPageLink={false} />

        <MidYearHandoff />

        <section
          id="switch-checklist"
          className="mx-auto max-w-6xl px-4 pb-12 sm:px-6"
          aria-labelledby="switch-checklist-title"
        >
          <div className="print-hidden flex flex-wrap items-end justify-between gap-3">
            <h2 id="switch-checklist-title" className="font-display text-3xl text-pine-deep">
              Switching checklist
            </h2>
            <PrintChecklistButton />
          </div>
          <p className="print-hidden mt-2 max-w-2xl text-sm leading-6 text-muted">
            Print this list or save it as a PDF to hand to your bookkeeper or CPA.
          </p>
          <div className="switch-print-header hidden">
            <p className="switch-print-brand">Blossom Payroll</p>
            <h1>Switching checklist</h1>
            <p>blossompayroll.com/switch · Questions? Call 432-994-5563</p>
          </div>
          <ol className="switch-print-list mt-5 grid gap-3 md:grid-cols-2">
            {CHECKLIST.map((item) => (
              <li key={item} className="flex gap-3 rounded-2xl border border-line bg-white p-4 text-sm leading-6 text-muted">
                <span aria-hidden="true" className="switch-print-box mt-1 inline-block h-4 w-4 shrink-0 rounded border border-line" />
                <span>{item}</span>
              </li>
            ))}
          </ol>
          <div className="switch-print-notes hidden">
            <p>Notes for your bookkeeper or CPA</p>
            <div className="switch-print-line" />
            <div className="switch-print-line" />
            <div className="switch-print-line" />
          </div>
          <p className="mt-5 max-w-3xl text-sm leading-6 text-muted">
            Questions about your tax filings or year-end forms when you change providers? Check with your CPA, and call us at{" "}
            <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">
              432-994-5563
            </a>{" "}
            if you want a hand with the move.
          </p>
        </section>
        <MigrationRequestForm />
      </main>

      <PublicFooter />
    </div>
  );
}
