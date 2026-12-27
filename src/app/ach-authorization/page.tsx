import { PublicFooter } from "@/components/PublicFooter";
import { ACH_AUTH_TEXT, COUNSEL_REVIEW_NOTICE } from "@/lib/legal-contracts";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Payroll Processing and ACH Debit Authorization",
  description: "ACH debit authorization agreement for Blossom Payroll customers.",
  path: "/ach-authorization",
});

export default function AchAuthorizationPage() {
  return (
    <main className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="font-display text-4xl text-pine-deep">Payroll Processing & ACH Debit Authorization</h1>
        <p className="mt-3 text-sm text-muted">{COUNSEL_REVIEW_NOTICE}</p>
        <p className="mt-6 whitespace-pre-wrap text-sm leading-6">{ACH_AUTH_TEXT}</p>
      </div>
      <PublicFooter />
    </main>
  );
}
