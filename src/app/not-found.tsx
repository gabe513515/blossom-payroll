import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PublicFooter } from "@/components/PublicFooter";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="min-h-screen overflow-x-hidden bg-paper">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree logo for Blossom Payroll"
            width={56}
            height={56}
            className="h-14 w-14 rounded-2xl object-cover"
            priority
          />
          <span>
            <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom</span>
            <span className="block font-display text-2xl leading-none text-pine-deep">Payroll</span>
          </span>
        </Link>
      </header>
      <section className="mx-auto max-w-3xl px-4 pb-16 pt-4 sm:px-6">
        <div className="rounded-[2rem] border border-line bg-white p-6 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Page not found</p>
          <h1 className="mt-3 font-display text-4xl text-pine-deep">We could not find that page.</h1>
          <p className="mt-4 text-sm leading-7 text-muted sm:text-base">
            The link may be old, or the address may have a typo. You can head home, look at plans, or sign in to your company.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/" className="inline-flex min-h-12 items-center rounded-full bg-pine px-5 text-sm font-semibold text-white">
              Home
            </Link>
            <Link href="/#pricing" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-5 text-sm font-semibold text-pine-deep">
              Plans
            </Link>
            <Link href="/signin" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-5 text-sm font-semibold text-pine-deep">
              Sign in
            </Link>
          </div>
        </div>
      </section>
      <PublicFooter />
    </main>
  );
}
