import Link from "next/link";
import {
  CAPABILITIES_LATER_LEAD,
  CAPABILITIES_TITLE,
  CAPABILITIES_TODAY_LEAD,
  CHECK_FUTURE_ITEMS,
  LIVE_TODAY_ITEMS,
  MONEY_NOTICE,
  NOT_ADVICE_NOTICE,
} from "@/lib/legal-disclosures";

/** Honest "live today vs. coming with Check" disclosure used on public marketing pages. */
export function CapabilitiesDisclosure({ id = "what-works-today" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <div className="rounded-3xl border border-line bg-white p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Honest feature status</p>
        <h2 id={id + "-title"} className="mt-1 font-display text-2xl text-pine-deep sm:text-3xl">
          {CAPABILITIES_TITLE}
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl bg-paper p-4">
            <h3 className="font-medium text-pine-deep">Available today</h3>
            <p className="mt-1 text-sm leading-6 text-muted">{CAPABILITIES_TODAY_LEAD}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted">
              {LIVE_TODAY_ITEMS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl bg-paper p-4">
            <h3 className="font-medium text-pine-deep">Coming later with Check</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted">
              {CHECK_FUTURE_ITEMS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="mt-2 text-sm leading-6 text-muted">{CAPABILITIES_LATER_LEAD}</p>
          </div>
        </div>
        <p className="mt-4 text-xs leading-5 text-muted">{NOT_ADVICE_NOTICE}</p>
        <p className="mt-2 text-xs leading-5 text-muted">
          {MONEY_NOTICE}{" "}
          <Link href="/trust" className="text-pine-deep underline">
            Read Trust &amp; Compliance
          </Link>
          {" · "}
          <Link href="/terms" className="text-pine-deep underline">
            Terms of Service
          </Link>
        </p>
      </div>
    </section>
  );
}
