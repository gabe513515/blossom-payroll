import Link from "next/link";

const PHONE_LINK = "tel:4329945563";

/**
 * Honest founder story and founding-business invitation.
 * No reviews, star ratings, testimonials, or years-in-business claims appear here,
 * so the section stays within the FTC fake reviews rule (16 CFR Part 465) and the Texas DTPA.
 */
export function MidlandFounderStory({ id = "midland-founder-story" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <div className="grid gap-8 rounded-3xl border border-line bg-white p-6 sm:p-8 lg:grid-cols-2 lg:gap-12">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-copper">From the founders</p>
          <h2 id={id + "-title"} className="mt-1 font-display text-3xl text-pine-deep">
            Built in Midland, Texas
          </h2>
          <div className="mt-4 grid gap-4 text-sm leading-7 text-muted">
            <p>
              We are Gabriel Espinoza and Timothy Galloway, and we built Blossom Payroll here in Midland, Texas, at 2300 S Lamesa Rd, Midland, TX 79701.
            </p>
            <p>
              We built it for the businesses around us: the shops, field crews, restaurants, salons, and small offices across West Texas. Too often, hiring one more worker meant a bigger payroll bill, because the price went up for every employee, extra features came with surprise add-on charges, and a simple question on payday meant waiting in a call center queue.
            </p>
            <p>
              So we made payroll simpler for local owners. You get one flat monthly price of $49, $99, or $199 based on your team size, with scheduling and a time clock built in. If you run a register, Blossom POS is an optional $100 a month. And when you call{" "}
              <a href={PHONE_LINK} className="whitespace-nowrap font-semibold text-pine-deep underline">432-994-5563</a>, one of us picks up.
            </p>
          </div>
          <dl className="mt-5 grid gap-3 border-t border-line pt-5 text-sm sm:grid-cols-3">
            <div>
              <dt className="font-medium text-pine-deep">Flat monthly price</dt>
              <dd className="mt-1 text-muted">$49, $99, or $199</dd>
            </div>
            <div>
              <dt className="font-medium text-pine-deep">Scheduling and time clock</dt>
              <dd className="mt-1 text-muted">Built in, no add-on fee</dd>
            </div>
            <div>
              <dt className="font-medium text-pine-deep">Optional Blossom POS</dt>
              <dd className="mt-1 text-muted">$100 a month</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl bg-paper p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-copper">Local businesses</p>
          <h3 id={id + "-founding-title"} className="mt-1 font-display text-2xl text-pine-deep">
            Midland &amp; Odessa Founding Business Program
          </h3>
          <p className="mt-3 text-sm leading-7 text-muted">
            We are inviting the first 5 local businesses in Midland and Odessa to become founding Blossom Payroll customers. Call{" "}
            <a href={PHONE_LINK} className="whitespace-nowrap font-semibold text-pine-deep underline">432-994-5563</a>{" "}
            and Gabriel or Timothy will sit down with you for free hands-on setup, walk through your first payroll with you, and give you your first month free.
          </p>
          <ul className="mt-4 grid gap-2 text-sm leading-6 text-pine-deep">
            <li className="flex gap-2"><span aria-hidden="true" className="text-copper">&#10003;</span><span>Free hands-on setup with a founder</span></li>
            <li className="flex gap-2"><span aria-hidden="true" className="text-copper">&#10003;</span><span>A walkthrough of your first payroll run</span></li>
            <li className="flex gap-2"><span aria-hidden="true" className="text-copper">&#10003;</span><span>Your first month free</span></li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-3">
            <a href={PHONE_LINK} className="inline-flex min-h-12 items-center rounded-full bg-pine px-6 text-sm font-semibold text-white">
              Call 432-994-5563
            </a>
            <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-5 text-sm font-semibold text-pine-deep">
              Add your company
            </Link>
          </div>
          <p className="mt-5 border-t border-line pt-4 text-xs leading-6 text-muted">
            There are no customer reviews here yet. As founding shops finish their first pay runs, we will publish verified reviews from those real local businesses in this spot. We will never post bought or made-up testimonials.
          </p>
        </div>
      </div>
    </section>
  );
}
