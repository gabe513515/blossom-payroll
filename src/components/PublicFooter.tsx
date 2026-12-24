import Link from "next/link";
import { FeedbackLink } from "@/components/FeedbackLink";
import { FOOTER_DISCLAIMER } from "@/lib/legal-disclosures";

export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <p className="mx-auto max-w-6xl px-4 pt-5 text-xs leading-5 text-muted sm:px-6">{FOOTER_DISCLAIMER}</p>
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 pb-28 pt-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pb-6">
        <p>© 2026 Blossom Payroll · Owned by Gabriel Eduardo Rafael Espinoza</p>
        <p>
          <Link href="/why-us" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Why Us</Link>
          {" · "}
          <Link href="/employee" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Employee Portal</Link>
          {" · "}
          <Link href="/compare" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Compare</Link>
          {" · "}
          <Link href="/calculator" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Payroll calculator</Link>
          {" · "}
          <Link href="/pos" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">POS</Link>
          {" · "}
          <Link href="/midland-odessa-payroll" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Midland &amp; Odessa</Link>
          {" · "}
          <Link href="/restaurant-retail-payroll-pos" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Restaurant &amp; Retail</Link>
          {" · "}
          <Link href="/texas-small-business-payroll" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Texas Payroll</Link>
          {" · "}
          <Link href="/contractor-1099-payroll" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">1099 Contractors</Link>
          {" · "}
          <Link href="/oilfield-field-service-payroll" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Oilfield &amp; Field Service</Link>
          {" · "}
          <Link href="/salon-barbershop-auto-shop-payroll" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Salons &amp; Auto Shops</Link>
          {" · "}
          <Link href="/templates" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Templates</Link>
          {" · "}
          <FeedbackLink />
          {" · "}
          <Link href="/trust" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Trust &amp; Compliance</Link>
          {" · "}
          <Link href="/privacy" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Privacy</Link>
          {" · "}
          <Link href="/terms" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">Terms</Link>
          {" · "}
          <a href="tel:4329945563" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">432-994-5563</a>
          {" · "}
          <a href="mailto:gabeespinoza66@gmail.com" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-pine-deep">gabeespinoza66@gmail.com</a>
        </p>
      </div>
    </footer>
  );
}
