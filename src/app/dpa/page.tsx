import { PublicFooter } from "@/components/PublicFooter";
import { COUNSEL_REVIEW_NOTICE, DPA_TEXT } from "@/lib/legal-contracts";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Data Processing Agreement",
  description: "Blossom Payroll data processing agreement template for employer customers.",
  path: "/dpa",
});

export default function DpaPage() {
  return (
    <main className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="font-display text-4xl text-pine-deep">Data Processing Agreement</h1>
        <p className="mt-3 text-sm text-muted">{COUNSEL_REVIEW_NOTICE}</p>
        <p className="mt-6 whitespace-pre-wrap text-sm leading-6">{DPA_TEXT}</p>
      </div>
      <PublicFooter />
    </main>
  );
}
