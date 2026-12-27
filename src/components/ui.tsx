"use client";

import { X } from "lucide-react";
import { useEffect } from "react";

export function Button({
  children,
  onClick,
  type = "button",
  variant = "primary",
  disabled,
  className = "",
  "aria-label": ariaLabel,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  variant?: "primary" | "secondary" | "ghost" | "danger" | "clockIn" | "clockOut";
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const styles = {
    primary: "bg-pine text-white hover:bg-pine-deep",
    secondary: "bg-white text-ink border border-line hover:bg-paper",
    ghost: "bg-transparent text-pine hover:bg-white/70",
    danger: "bg-alert text-white hover:bg-[#7e2f28]",
    clockIn: "bg-[#16A34A] font-bold text-white hover:bg-[#15803D] active:bg-[#166534] disabled:bg-[#16A34A] disabled:text-white",
    clockOut: "bg-[#991B1B] font-bold text-white hover:bg-[#7F1D1D] active:bg-[#7F1D1D] disabled:bg-[#991B1B] disabled:text-white",
  }[variant];
  const punch = variant === "clockIn" || variant === "clockOut";
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium transition ${
        punch ? "disabled:cursor-not-allowed disabled:opacity-90" : "disabled:opacity-50"
      } ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium text-ink">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  "min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-base text-ink outline-none";

export const invalidInputClass =
  "min-h-11 w-full rounded-2xl border border-red-500 bg-white px-3 text-base text-ink outline-none ring-1 ring-red-500";

export function controlClass(invalid?: boolean) {
  return invalid ? invalidInputClass : inputClass;
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs font-medium text-red-600 mt-1">{message}</p>;
}

export function AuthErrorAlert({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
    >
      {message}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#1c2421]/40 p-0 sm:items-center sm:p-6">
      <button className="absolute inset-0 cursor-default" aria-label="Close dialog" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        className="relative z-10 max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-card p-5 pb-28 shadow-2xl sm:max-w-lg sm:rounded-3xl sm:pb-5"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="dialog-title" className="font-display text-2xl text-pine-deep">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="grid h-10 w-10 place-items-center rounded-full bg-paper text-ink"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "good" | "warn" | "bad" | "pine";
}) {
  const styles = {
    neutral: "bg-paper text-muted",
    good: "bg-[#e5f3eb] text-leaf",
    warn: "bg-[#f8ead7] text-[#8a5a12]",
    bad: "bg-[#f8e4e1] text-alert",
    pine: "bg-[#e7f1ff] text-pine",
  }[tone];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${styles}`}>
      {children}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">{eyebrow}</p>
        <h1 className="mt-1 font-display text-2xl text-pine-deep sm:text-4xl">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-muted sm:mt-2">{description}</p>
      </div>
      {actions ? <div className="flex min-w-0 max-w-full flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded-2xl border-2 border-red-500 bg-red-50 px-4 py-3 text-sm font-semibold leading-6 text-red-800"
    >
      {message}
    </div>
  );
}
