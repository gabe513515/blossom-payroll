"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquareHeart, Star, X } from "lucide-react";

export const OPEN_FEEDBACK_EVENT = "blossom:open-feedback";

type Me = {
  signedOut?: boolean;
  email?: string;
  name?: string;
  role?: string;
  companyName?: string;
  superAdmin?: boolean;
};

const CATEGORIES = [
  { id: "suggestion", label: "Suggestion" },
  { id: "review", label: "Review" },
  { id: "issue", label: "Issue / bug" },
  { id: "other", label: "Other" },
] as const;

const fieldClass =
  "min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base text-ink outline-none focus:border-pine";

export function openFeedbackBox() {
  window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT));
}

export function FeedbackBox() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]["id"]>("suggestion");
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const signedIn = Boolean(me && !me.signedOut && me.email);
  const appChrome = signedIn && !pathname.startsWith("/onboarding/");

  useEffect(() => {
    const onOpen = () => {
      setSent(false);
      setOpen(true);
    };
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { signedOut: true }))
      .then((data: Me) => {
        if (!cancelled) setMe(data);
      })
      .catch(() => {
        if (!cancelled) setMe({ signedOut: true });
      });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const timer = window.setTimeout(() => messageRef.current?.focus(), 50);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (message.trim().length < 3) {
      setError("Please share a few words about your review, suggestion, or issue.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category,
          rating: rating || null,
          message,
          name: signedIn ? "" : name,
          email: signedIn ? "" : email,
          website,
          pageUrl: window.location.href,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "We couldn't send your message. Please try again.");
      setSent(true);
      setMessage("");
      setRating(0);
      setName("");
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send your message. Please try again.");
    } finally {
      setSending(false);
    }
  }

  const launcherPosition = appChrome
    ? "bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-5"
    : "bottom-[calc(1rem+env(safe-area-inset-bottom))]";

  return (
    <>
      {!open ? (
        <button
          type="button"
          onClick={() => {
            setSent(false);
            setOpen(true);
          }}
          aria-label="Open the review and suggestion box"
          className={"print-hidden fixed right-3 z-40 inline-flex min-h-12 items-center gap-2 rounded-full bg-pine px-4 text-sm font-semibold text-white shadow-lg transition hover:bg-pine-deep sm:right-5 " + launcherPosition}
        >
          <MessageSquareHeart size={18} aria-hidden="true" />
          <span>Feedback</span>
        </button>
      ) : null}

      {open ? (
        <div className="print-hidden fixed inset-0 z-50 flex items-end justify-center bg-[#10233f]/40 p-0 sm:items-center sm:p-6">
          <button type="button" className="absolute inset-0 cursor-default" aria-label="Close feedback" onClick={close} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-title"
            className="relative z-10 max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-lg sm:rounded-3xl"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
                <h2 id="feedback-title" className="font-display text-2xl text-pine-deep">
                  Reviews &amp; suggestions
                </h2>
              </div>
              <button
                type="button"
                onClick={close}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper text-ink"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {sent ? (
              <div className="py-4 text-center" role="status">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#e5f3eb] text-leaf">
                  <MessageSquareHeart size={26} aria-hidden="true" />
                </div>
                <p className="mt-4 font-display text-2xl text-pine-deep">Thank you!</p>
                <p className="mt-2 text-sm leading-6 text-muted">
                  Your message was sent straight to the Blossom Payroll owners. We read every review and suggestion.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSent(false)}
                    className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep"
                  >
                    Send another
                  </button>
                  <button
                    type="button"
                    onClick={close}
                    className="inline-flex min-h-11 items-center rounded-full bg-pine px-5 text-sm font-medium text-white"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={submit} className="grid gap-4" noValidate>
                <p className="text-sm leading-6 text-muted">
                  Tell us what&apos;s working, what could be better, or if something isn&apos;t running right. Your
                  message goes directly to the owners.
                </p>

                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium text-ink">What is this about?</legend>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORIES.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={category === item.id}
                        onClick={() => setCategory(item.id)}
                        className={
                          "inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm " +
                          (category === item.id
                            ? "border-pine bg-pine text-white"
                            : "border-line bg-white text-pine-deep hover:bg-paper")
                        }
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div>
                  <p className="mb-1 text-sm font-medium text-ink">
                    Rating <span className="font-normal text-muted">(optional)</span>
                  </p>
                  <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
                    {[1, 2, 3, 4, 5].map((value) => {
                      const active = value <= (hoverRating || rating);
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={rating === value}
                          aria-label={value + (value === 1 ? " star" : " stars")}
                          onClick={() => setRating(rating === value ? 0 : value)}
                          onMouseEnter={() => setHoverRating(value)}
                          onMouseLeave={() => setHoverRating(0)}
                          className="grid h-11 w-11 place-items-center rounded-full hover:bg-paper"
                        >
                          <Star
                            size={24}
                            aria-hidden="true"
                            className={active ? "fill-[#f2b632] text-[#d99a17]" : "text-line"}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium text-ink">Your review, suggestion, or issue</span>
                  <textarea
                    ref={messageRef}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    maxLength={5000}
                    rows={5}
                    required
                    placeholder="Share a review, suggestion, or issue… e.g. “The app is running slow.”"
                    className="w-full rounded-2xl border border-line bg-white px-3 py-2.5 text-base text-ink outline-none focus:border-pine"
                  />
                </label>

                {signedIn ? (
                  <p className="rounded-2xl bg-paper px-3 py-2 text-xs leading-5 text-muted">
                    Sending as <span className="font-medium text-ink">{me?.name || me?.email}</span>
                    {me?.email && me?.name ? " (" + me.email + ")" : ""}
                    {me?.companyName ? " · " + me.companyName : ""}. Your account details are included so we can follow
                    up.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm">
                      <span className="font-medium text-ink">
                        Name <span className="font-normal text-muted">(optional)</span>
                      </span>
                      <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        maxLength={120}
                        autoComplete="name"
                        className={fieldClass}
                      />
                    </label>
                    <label className="grid gap-1.5 text-sm">
                      <span className="font-medium text-ink">
                        Email <span className="font-normal text-muted">(optional)</span>
                      </span>
                      <input
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        maxLength={120}
                        autoComplete="email"
                        placeholder="If you'd like a reply"
                        className={fieldClass}
                      />
                    </label>
                  </div>
                )}

                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label>
                    Website
                    <input
                      tabIndex={-1}
                      autoComplete="off"
                      value={website}
                      onChange={(event) => setWebsite(event.target.value)}
                    />
                  </label>
                </div>

                {error ? (
                  <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                    {error}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex min-h-12 items-center justify-center rounded-full bg-pine px-5 text-sm font-semibold text-white transition hover:bg-pine-deep disabled:opacity-60"
                >
                  {sending ? "Sending…" : "Send to the owners"}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
