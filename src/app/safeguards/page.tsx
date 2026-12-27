import { PublicFooter } from "@/components/PublicFooter";
import { COUNSEL_REVIEW_NOTICE, GLBA_WISP_TEXT } from "@/lib/legal-contracts";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "GLBA Safeguards Disclosure",
  description: "Written information security program disclosure for Blossom Payroll.",
  path: "/safeguards",
});

export default function SafeguardsPage() {
  return (
    <main className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="font-display text-4xl text-pine-deep">GLBA Safeguards Disclosure</h1>
        <p className="mt-3 text-sm text-muted">{COUNSEL_REVIEW_NOTICE}</p>
        <p className="mt-6 whitespace-pre-wrap text-sm leading-6">{GLBA_WISP_TEXT}</p>
      </div>
      <PublicFooter />
    </main>
  );
}
