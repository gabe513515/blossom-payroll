import type { Metadata } from "next";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";
import { formatChangelogDate, sortedChangelog } from "@/lib/changelog";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "What's New",
  description: "Updates and improvements to Blossom Payroll, newest first.",
  path: "/whats-new",
});

export default function WhatsNewPage() {
  const entries = sortedChangelog();
  return (
    <>
      <main className="min-h-screen bg-paper">
        <div className="mx-auto max-w-3xl px-4 py-10">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
          <h1 className="mt-2 font-display text-4xl text-pine-deep">What&apos;s new</h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            Updates and improvements to Blossom Payroll, newest first. Have an idea? Use the Feedback button.
          </p>
          <ol className="mt-8 grid gap-4">
            {entries.map((entry) => (
              <li key={entry.id} className="rounded-3xl border border-line bg-card p-5">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-copper">
                  <time dateTime={entry.date}>{formatChangelogDate(entry.date)}</time>
                </p>
                <h2 className="mt-1 font-display text-2xl text-pine-deep">{entry.title}</h2>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-ink">
                  {entry.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-sm text-muted">
            <Link href="/" className="font-medium text-pine-deep underline">Back to home</Link>
          </p>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
