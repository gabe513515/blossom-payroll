"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GripVertical, MessageCircleHeart, Star, X } from "lucide-react";
import {
  FEEDBACK_EDGE_MARGIN,
  FEEDBACK_POSITION_KEY,
  clampFeedbackPosition,
  movedBeyondThreshold,
  parseStoredFeedbackPosition,
  type FeedbackPosition,
} from "@/lib/feedback-position";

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

/** Height of fixed bottom chrome: the app's mobile tab bar or the public mobile sales bar. */
function bottomChromeHeight(): number {
  for (const selector of ["[data-app-bottom-nav]", "[data-mobile-sales-bar]"]) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el && el.getClientRects().length > 0) return el.getBoundingClientRect().height;
  }
  return 0;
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
  const launcherRef = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<FeedbackPosition | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startPointer: FeedbackPosition;
    startPosition: FeedbackPosition;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const clampToViewport = useCallback((next: FeedbackPosition): FeedbackPosition => {
    const rect = launcherRef.current?.getBoundingClientRect();
    const navHeight = bottomChromeHeight();
    // Use the visible viewport (mobile browser toolbars, pinch-zoom) so the button
    // can never end up hidden behind browser chrome.
    const vv = window.visualViewport;
    return clampFeedbackPosition(
      next,
      { width: vv?.width ?? window.innerWidth, height: vv?.height ?? window.innerHeight },
      { width: rect?.width ?? 140, height: rect?.height ?? 48 },
      FEEDBACK_EDGE_MARGIN,
      navHeight > 0 ? navHeight + FEEDBACK_EDGE_MARGIN : 0,
    );
  }, []);

  // Restore the spot the user last dragged the button to.
  useEffect(() => {
    if (open) return;
    let stored: FeedbackPosition | null = null;
    try {
      stored = parseStoredFeedbackPosition(window.localStorage.getItem(FEEDBACK_POSITION_KEY));
    } catch {
      stored = null;
    }
    if (stored) setPosition(clampToViewport(stored));
  }, [open, clampToViewport]);

  // Keep it on screen when the window is resized or the phone is rotated.
  useEffect(() => {
    const onResize = () => setPosition((current) => (current ? clampToViewport(current) : current));
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, [clampToViewport]);

  function onLauncherPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startPointer: { x: event.clientX, y: event.clientY },
      startPosition: { x: rect.left, y: rect.top },
      moved: false,
    };
    suppressClickRef.current = false;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onLauncherPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const current = { x: event.clientX, y: event.clientY };
    if (!drag.moved && !movedBeyondThreshold(drag.startPointer, current)) return;
    if (!drag.moved) {
      drag.moved = true;
      setDragging(true);
    }
    event.preventDefault();
    setPosition(
      clampToViewport({
        x: drag.startPosition.x + (current.x - drag.startPointer.x),
        y: drag.startPosition.y + (current.y - drag.startPointer.y),
      }),
    );
  }

  function finishLauncherDrag(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (!drag.moved) return;
    suppressClickRef.current = true;
    setDragging(false);
    const rect = launcherRef.current?.getBoundingClientRect();
    if (rect) {
      const saved = clampToViewport({ x: rect.left, y: rect.top });
      setPosition(saved);
      try {
        window.localStorage.setItem(FEEDBACK_POSITION_KEY, JSON.stringify(saved));
      } catch {
        /* ignore */
      }
    }
  }

  const signedIn = Boolean(me && !me.signedOut && me.email);
  // The signed-in profile is only fetched when the box opens, so detect the app's
  // mobile bottom tab bar directly. Otherwise the launcher sat on top of the tabs.
  const [hasBottomNav, setHasBottomNav] = useState(false);
  const [hasSalesBar, setHasSalesBar] = useState(false);
  useEffect(() => {
    const update = () => {
      const nav = document.querySelector<HTMLElement>("[data-app-bottom-nav]");
      setHasBottomNav(Boolean(nav) && nav!.getClientRects().length > 0);
      const bar = document.querySelector<HTMLElement>("[data-mobile-sales-bar]");
      setHasSalesBar(Boolean(bar) && bar!.getClientRects().length > 0);
    };
    update();
    window.addEventListener("blossom:sales-bar-changed", update);
    // The app shell renders its tab bar only after the access check resolves,
    // which can be later than this effect, so watch for it being added.
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("blossom:sales-bar-changed", update);
    };
  }, [pathname, open]);
  const appChrome = hasBottomNav || (signedIn && !pathname.startsWith("/onboarding/"));

  useEffect(() => {
    if (open) return;
    setPosition((current) => (current ? clampToViewport(current) : current));
  }, [hasBottomNav, hasSalesBar, open, clampToViewport]);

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
    : hasSalesBar
      ? "bottom-[calc(5rem+env(safe-area-inset-bottom))]"
      : // On phones (<640px) the default spot is lifted just above the homepage hero's
        // "Try live demo" button so it never covers it; short phones keep the 1rem offset.
        // Desktop (sm:) keeps the original bottom-right offset.
        "bottom-[calc(1rem+env(safe-area-inset-bottom))] max-sm:bottom-[max(1rem,calc(100dvh-44.75rem))] sm:bottom-[calc(1rem+env(safe-area-inset-bottom))]";

  return (
    <>
      {!open ? (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => {
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              return;
            }
            setSent(false);
            setOpen(true);
          }}
          onPointerDown={onLauncherPointerDown}
          onPointerMove={onLauncherPointerMove}
          onPointerUp={finishLauncherDrag}
          onPointerCancel={finishLauncherDrag}
          onLostPointerCapture={finishLauncherDrag}
          draggable={false}
          aria-label="Open the review and suggestion box. Drag to move this button."
          title="Tap to send feedback. Drag to move this button."
          style={
            position
              ? { left: position.x, top: position.y, right: "auto", bottom: "auto", touchAction: "none" }
              : { touchAction: "none" }
          }
          className={
            "feedback-launcher print-hidden fixed z-40 inline-flex min-h-12 select-none items-center gap-1.5 rounded-full bg-[#2563EB] py-0 pl-2.5 pr-4 text-sm font-semibold max-sm:h-11 max-sm:min-h-11 max-sm:w-11 max-sm:justify-center max-sm:gap-0 max-sm:px-0 max-sm:text-xs text-white shadow-lg ring-1 ring-white/40 transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] [-webkit-touch-callout:none] " +
            (dragging ? "cursor-grabbing scale-[1.03] shadow-xl " : "cursor-grab ") +
            "max-lg:hidden " +
            (position ? "" : "right-3 sm:right-5 " + launcherPosition)
          }
        >
          <GripVertical size={16} aria-hidden="true" className="opacity-70 max-sm:hidden" />
          <MessageCircleHeart size={18} aria-hidden="true" />
          <span className="max-sm:hidden">Feedback</span>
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
                  Feedback &amp; suggestions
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
                  <MessageCircleHeart size={26} aria-hidden="true" />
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
