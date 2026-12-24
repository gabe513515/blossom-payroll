import { LeadForm } from "@/components/LeadForm";

/**
 * Walkthrough request form for industry landing pages, so owners who would rather talk
 * before signing up can leave their details instead of leaving the page.
 */
export function WalkthroughLeadSection({
  source,
  idPrefix,
  id = "walkthrough",
}: {
  source: string;
  idPrefix: string;
  id?: string;
}) {
  return (
    <section id={id} className="mt-8 scroll-mt-24" aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">
        Want a quick walkthrough or help switching?
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
        If you&apos;d rather talk it through before signing up, leave your details and Gabriel or Timothy will get back
        to you. Call or request a walkthrough to ask about your first month free.
      </p>
      <div className="mt-4">
        <LeadForm source={source} idPrefix={idPrefix} />
      </div>
    </section>
  );
}
