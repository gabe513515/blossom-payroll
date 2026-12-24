import { SMALL_BUSINESS_FAQS } from "@/lib/small-business-faq";

export function SmallBusinessFaq({ id = "small-business-faq" }: { id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-4 pb-12 sm:px-6" aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"} className="font-display text-3xl text-pine-deep">
        Small business payroll FAQ
      </h2>
      <div className="mt-4 grid gap-3">
        {SMALL_BUSINESS_FAQS.map((item) => (
          <details key={item.q} className="group rounded-3xl border border-line bg-white p-5 open:shadow-sm">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-medium text-pine-deep [&::-webkit-details-marker]:hidden">
              <span>{item.q}</span>
              <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line text-lg leading-none transition group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-2 text-sm leading-6 text-muted">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
