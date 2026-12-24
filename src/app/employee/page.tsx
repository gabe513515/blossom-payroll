import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";
import { JsonLd } from "@/components/JsonLd";
import { absoluteUrl, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Employee Portal",
  description:
    "Employees: sign in to your Blossom Payroll Employee Portal to see pay stubs, year-end totals, hours, schedule, and PTO. You never need to create a company.",
  path: "/employee",
  index: true,
});

export default function EmployeePortalPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: "Blossom Payroll Employee Portal",
          url: absoluteUrl("/employee"),
          description:
            "Employees: sign in to your Blossom Payroll Employee Portal to see pay stubs, year-end totals, hours, schedule, and PTO. You never need to create a company.",
        }}
      />
      <main className="min-h-screen overflow-x-hidden bg-paper">
      <header className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/blossom-logo.jpg" alt="Cherry blossom tree logo for Blossom Payroll" width={56} height={56} className="h-14 w-14 rounded-2xl object-cover" priority />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom</span>
            <span className="block font-display text-2xl leading-none text-pine-deep">Payroll</span>
          </span>
        </Link>
        <nav aria-label="Site" className="flex flex-wrap items-center gap-2">
          <Link href="/" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            For employers
          </Link>
          <Link href="/signin?portal=employee" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white">
            Employee sign in
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-3xl px-4 pb-12 pt-2 sm:px-6">
        <div className="rounded-[2rem] border border-line bg-white p-6 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Employee Portal</p>
          <h1 className="mt-2 font-display text-4xl leading-tight text-pine-deep">Sign in to your Employee Portal</h1>
          <p className="mt-4 text-base leading-7 text-muted">
            If your employer uses Blossom Payroll, this is where you see your own pay stubs, year-end totals, hours, schedule, and PTO. You do not create a company, and you never pay anything.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signin?portal=employee" className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white hover:bg-pine-deep">
              Sign in to Employee Portal
            </Link>
            <Link href="/signup?portal=employee" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-6 text-sm font-medium text-pine-deep">
              First time here? Create your employee login
            </Link>
          </div>

          <h2 className="mt-10 font-display text-2xl text-pine-deep">How to get in</h2>
          <ol className="mt-4 grid gap-3 text-sm leading-6 text-muted">
            <li className="rounded-2xl bg-paper p-4"><strong className="text-pine-deep">1. Use the email your employer has on file.</strong> Your employer adds you, or sends you an offer or invite, using your email address.</li>
            <li className="rounded-2xl bg-paper p-4"><strong className="text-pine-deep">2. Create your login once, or sign in.</strong> If you finished an onboarding link, you already chose a password. Otherwise choose &ldquo;Create your employee login&rdquo; and leave the company name blank.</li>
            <li className="rounded-2xl bg-paper p-4"><strong className="text-pine-deep">3. Open your Employee Portal.</strong> You land on your own dashboard with your clock, hours, schedule, and pay. You are never asked to create a company.</li>
          </ol>

          <h2 className="mt-10 font-display text-2xl text-pine-deep">Can&apos;t see your pay or hours?</h2>
          <p className="mt-3 text-sm leading-6 text-muted">
            That usually means your login email is different from the email your employer saved for you, or your employer has not added you yet. Ask your employer to check the email on your employee record, or call Blossom Payroll at{" "}
            <a href="tel:4329945563" className="whitespace-nowrap font-medium text-pine-deep underline">432-994-5563</a>.
          </p>

          <p className="mt-8 text-sm text-muted">
            Own a business?{" "}
            <Link href="/signup" className="font-medium text-pine-deep underline">Add your company</Link>
            {" "}or{" "}
            <Link href="/signin" className="font-medium text-pine-deep underline">employer sign in</Link>.
          </p>
        </div>
      </section>

      <PublicFooter />
    </main>
    </>
  );
}
