import type { Metadata } from "next";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Accessibility Statement",
  description:
    "Blossom Payroll's commitment to WCAG 2.1 Level AA accessibility, the practices we follow, and how to get help or report an accessibility barrier.",
  path: "/accessibility",
});

export default function AccessibilityPage() {
  return (
    <main className="min-h-screen bg-paper">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
        <h1 className="mt-2 font-display text-4xl text-pine-deep">Accessibility Statement</h1>
        <p className="mt-3 text-sm text-muted">Last updated: December 24, 2026</p>
        <div className="mt-6 grid gap-4 text-sm leading-6 text-ink">
          <p>
            Blossom Payroll wants every employer, manager, employee, and contractor to be able to use our website and
            payroll tools, including people who use screen readers, keyboard navigation, screen magnification, or other
            assistive technology. We are committed to working toward conformance with the Web Content Accessibility
            Guidelines (WCAG) 2.1 Level AA, the standard commonly used to measure accessibility under Title III of the
            Americans with Disabilities Act (ADA).
          </p>

          <h2 className="font-display text-2xl text-pine-deep">What we do today</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Keyboard navigation:</strong> links, buttons, and form fields can be reached and used with a
              keyboard, and a &quot;Skip to main content&quot; link appears at the top of each page.
            </li>
            <li>
              <strong>Semantic structure:</strong> pages use headings, landmarks such as header, navigation, main, and
              footer, and descriptive link text so assistive technology can navigate them.
            </li>
            <li>
              <strong>Color contrast:</strong> text and buttons use our dark pine and ink colors on light backgrounds to
              keep contrast readable.
            </li>
            <li>
              <strong>Forms:</strong> inputs have visible labels, required fields are marked, and errors are shown in text
              next to the form so they are not communicated by color alone.
            </li>
            <li>
              <strong>Mobile and zoom:</strong> layouts adapt to small screens and text can be enlarged with browser zoom.
            </li>
          </ul>

          <h2 className="font-display text-2xl text-pine-deep">Ongoing work</h2>
          <p>
            Accessibility is an ongoing effort. As we add features, we review new pages and workflows for keyboard access,
            labels, contrast, and screen reader support, and we fix issues we find or that are reported to us. We have not
            completed an independent third-party accessibility audit, and some areas may not yet fully meet WCAG 2.1
            Level AA. If you run into a barrier, please tell us so we can fix it.
          </p>

          <h2 className="font-display text-2xl text-pine-deep">Need help or found a barrier?</h2>
          <p>
            If any part of Blossom Payroll is hard to use, or you need help completing a task such as onboarding, viewing a
            pay stub, or signing a form, contact us and we will help you directly and work to fix the problem. Call{" "}
            <a href="tel:4329945563" className="whitespace-nowrap text-pine underline">432-994-5563</a> or email{" "}
            <a href="mailto:gabeespinoza66@gmail.com" className="text-pine underline">gabeespinoza66@gmail.com</a>. Please
            include the page address and a short description of the problem if you can.
          </p>
          <p>
            See also our <Link href="/privacy" className="text-pine underline">Privacy Policy</Link> and{" "}
            <Link href="/terms" className="text-pine underline">Terms of Service</Link>.
          </p>
        </div>
      </div>
      <PublicFooter />
    </main>
  );
}
