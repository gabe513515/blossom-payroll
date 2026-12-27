import Link from "next/link";
import { FeedbackLink } from "@/components/FeedbackLink";
import { SocialIcon } from "@/components/SocialIcon";
import { FOOTER_DISCLAIMER } from "@/lib/legal-disclosures";
import { SOCIAL_PROFILES } from "@/lib/social";

const linkClass = "inline-flex min-h-9 items-center text-sm text-pine-deep hover:underline";



export function PublicFooter() {
  return (
    <footer data-public-footer className="border-t border-line bg-white">
      <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
          <div>
            <p className="font-display text-xl text-pine-deep">Blossom Payroll</p>
            <p className="mt-2 max-w-xs text-sm leading-6 text-muted">
              Flat-rate payroll for small businesses, built in Midland, Texas.
            </p>
            <ul className="mt-4 flex items-center gap-2" aria-label="Blossom Payroll on social media">
              {SOCIAL_PROFILES.map((profile) => (
                <li key={profile.name}>
                  <a
                    href={profile.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={profile.label}
                    title={profile.name}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line text-pine-deep transition hover:border-pine hover:bg-paper"
                  >
                    <SocialIcon name={profile.name} />
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <nav aria-label="Product">
            <p className="text-sm font-semibold text-pine-deep">Product</p>
            <ul className="mt-2 grid gap-0.5">
                <li>
                  <Link href="/why-us" className={linkClass}>Why Us</Link>
                  <Link href="/about" className={linkClass}>About</Link>
                </li>
                <li>
                  <Link href="/demo" className={linkClass}>Live Demo Sandbox</Link>
                </li>
                <li>
                  <Link href="/trust" className={linkClass}>Trust &amp; Security</Link>
                </li>
                <li>
                  <Link href="/switch" className={linkClass}>Switch to Blossom</Link>
                </li>
                <li>
                  <Link href="/compare" className={linkClass}>Compare</Link>
                </li>
                <li>
                  <Link href="/calculator" className={linkClass}>Payroll calculator</Link>
                </li>
                <li>
                  <Link href="/pos" className={linkClass}>POS</Link>
                </li>
                <li>
                  <Link href="/templates" className={linkClass}>Templates</Link>
                </li>
                <li>
                  <Link href="/employee" className={linkClass}>Employee Portal</Link>
                </li>
            </ul>
          </nav>

          <nav aria-label="Industries and locations">
            <p className="text-sm font-semibold text-pine-deep">Industries</p>
            <ul className="mt-2 grid gap-0.5">
                <li>
                  <Link href="/midland-odessa-payroll" className={linkClass}>Midland &amp; Odessa</Link>
                </li>
                <li>
                  <Link href="/texas-small-business-payroll" className={linkClass}>Texas Payroll</Link>
                </li>
                <li>
                  <Link href="/restaurant-retail-payroll-pos" className={linkClass}>Restaurant &amp; Retail</Link>
                </li>
                <li>
                  <Link href="/contractor-1099-payroll" className={linkClass}>1099 Contractors</Link>
                </li>
                <li>
                  <Link href="/oilfield-field-service-payroll" className={linkClass}>Oilfield &amp; Field Service</Link>
                </li>
                <li>
                  <Link href="/salon-barbershop-auto-shop-payroll" className={linkClass}>Salons &amp; Auto Shops</Link>
                </li>
            </ul>
          </nav>

          <div>
            <p className="text-sm font-semibold text-pine-deep">Talk to us</p>
            <ul className="mt-2 grid gap-0.5">
              <li>
                <a href="tel:4329945563" className={linkClass + " font-medium"}>432-994-5563</a>
              </li>
              <li>
                <a href="mailto:gabeespinoza66@gmail.com" className={linkClass + " break-all"}>gabeespinoza66@gmail.com</a>
              </li>
              <li>
                <FeedbackLink className={linkClass} />
              </li>
              <li>
                <Link href="/trust" className={linkClass}>Trust &amp; Compliance</Link>
              </li>
              <li>
                <Link href="/status" className={linkClass}>System status</Link>
                  <Link href="/whats-new" className={linkClass}>What&apos;s new</Link>
              </li>
              <li>
                <Link href="/privacy" className={linkClass}>Privacy</Link>
              </li>
              <li>
                <Link href="/terms" className={linkClass}>Terms</Link>
              </li>
              <li>
                <Link href="/accessibility" className={linkClass}>Accessibility</Link>
              </li>
            </ul>
          </div>
        </div>

        <p className="mt-8 border-t border-line pt-5 text-xs leading-5 text-muted">{FOOTER_DISCLAIMER}</p>
        <p className="pb-24 pt-3 text-xs text-muted sm:pb-6">© 2026 Blossom Payroll · Owned by Gabriel Eduardo Rafael Espinoza &amp; Timothy Galloway</p>
      </div>
    </footer>
  );
}
