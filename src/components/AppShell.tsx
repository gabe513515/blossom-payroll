"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AccessProvider, canRunPayroll, useAccess } from "@/components/AccessProvider";
import { FeedbackLink } from "@/components/FeedbackLink";
import { InstallPrompt } from "@/components/InstallPrompt";
import { SuperAdminHeaderSwitcher, SuperAdminViewBar } from "@/components/SuperAdminViewBar";
import { WhatsNewNotice } from "@/components/WhatsNewNotice";
import { api } from "@/lib/api";
import { canRenderWithoutAccessCheck } from "@/lib/public-paths";
import {
  Banknote,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarOff,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CreditCard,
  HeartHandshake,
  Home,
  Landmark,
  Mail,
  ShieldAlert,
  ShoppingBag,
  UserPlus,
  Users,
  Wrench,
} from "lucide-react";

type NavItem = { href: string; label: string; icon: typeof Home };

function isActive(pathname: string, href: string) {
  const path = href.split("#")[0];
  if (path === "/") return pathname === "/";
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <AccessProvider>
      <ShellFrame>{children}</ShellFrame>
    </AccessProvider>
  );
}

function ShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const access = useAccess();
  const payroll = canRunPayroll(access);
  const manager = access.role === "manager";
  const payHref = "/my-pay";
  const nav: NavItem[] = payroll
    ? [
        { href: "/", label: "Home", icon: Home },
        ...(access.role === "admin" ? [{ href: "/billing", label: "Billing", icon: CreditCard }] : []),
        { href: "/schedule", label: "Schedule", icon: CalendarDays },
        { href: "/timesheets", label: "Hours", icon: ClipboardCheck },
        { href: "/timesheet-analytics", label: "Analytics", icon: BarChart3 },
        { href: "/pto", label: "PTO", icon: CalendarOff },
        { href: "/payroll", label: "Payroll", icon: Banknote },
        { href: "/pos", label: "POS & Inventory", icon: ShoppingBag },
        { href: "/templates", label: "Templates", icon: ClipboardList },
        { href: "/benefits#retirement", label: "401(k)", icon: Landmark },
        { href: "/hiring", label: "Hiring", icon: UserPlus },
        { href: "/directory", label: "People", icon: Users },
        { href: "/corrective-actions", label: "Write-ups", icon: ShieldAlert },
        { href: "/maintenance", label: "Maintenance", icon: Wrench },
        { href: "/company", label: "Company", icon: Briefcase },
        { href: "/invites", label: "Invites", icon: Mail },
        ...(access.firm ? [{ href: "/clients", label: "Clients", icon: Building2 }] : []),
        { href: "/benefits", label: "Benefits", icon: HeartHandshake },
        { href: "/policies", label: "HR", icon: BookOpen },
        { href: "/stats", label: "Labor", icon: BarChart3 },
        { href: "/audit", label: "Audit", icon: ClipboardCheck },
        { href: "/security", label: "Security", icon: Users },
      ]
    : manager
      ? [
          { href: "/", label: "Home", icon: Home },
          { href: "/schedule", label: "Schedule", icon: CalendarDays },
          { href: "/timesheets", label: "Hours", icon: ClipboardCheck },
          { href: "/timesheet-analytics", label: "Analytics", icon: BarChart3 },
          { href: "/pto", label: "PTO", icon: CalendarOff },
          { href: "/hiring", label: "Hiring", icon: UserPlus },
          { href: "/directory", label: "People", icon: Users },
          { href: "/corrective-actions", label: "Write-ups", icon: ShieldAlert },
          { href: "/maintenance", label: "Maintenance", icon: Wrench },
          { href: "/pos", label: "POS & Inventory", icon: ShoppingBag },
          { href: "/templates", label: "Templates", icon: ClipboardList },
          { href: payHref, label: "Pay", icon: Banknote },
          { href: "/my-hr", label: "My HR", icon: Briefcase },
          { href: "/clock", label: "Clock", icon: Clock },
          { href: "/benefits", label: "Benefits", icon: HeartHandshake },
          { href: "/policies", label: "HR", icon: BookOpen },
          { href: "/security", label: "Security", icon: Users },
        ]
      : [
          { href: "/", label: "Home", icon: Home },
          { href: "/clock", label: "Clock", icon: Clock },
          { href: "/my-hr", label: "My HR", icon: Briefcase },
          { href: "/maintenance", label: "Maintenance", icon: Wrench },
          { href: "/schedule", label: "My Schedule", icon: CalendarDays },
          { href: "/timesheets", label: "Timesheets", icon: ClipboardCheck },
          { href: "/pto", label: "PTO", icon: CalendarOff },
          { href: payHref, label: "Pay & W-2", icon: Banknote },
          { href: "/pos", label: "POS & Inventory", icon: ShoppingBag },
          { href: "/benefits", label: "Benefits", icon: HeartHandshake },
          { href: "/policies", label: "HR", icon: BookOpen },
          { href: "/security", label: "Security", icon: Users },
        ];
  const mobileNav = payroll
    ? [
        { href: "/", label: "Home", icon: Home },
        { href: "/schedule", label: "Schedule", icon: CalendarDays },
        { href: "/payroll", label: "Payroll", icon: Banknote },
        { href: "/directory", label: "People", icon: Users },
      ]
    : manager
      ? [
          { href: "/", label: "Home", icon: Home },
          { href: "/schedule", label: "Schedule", icon: CalendarDays },
          { href: "/timesheets", label: "Hours", icon: ClipboardCheck },
          { href: "/pto", label: "PTO", icon: CalendarOff },
        ]
      : [
          { href: "/", label: "Home", icon: Home },
          { href: "/clock", label: "Clock", icon: Clock },
          { href: "/my-hr", label: "My HR", icon: Briefcase },
          { href: "/schedule", label: "Schedule", icon: CalendarDays },
        ];
  const moreNav = nav.filter((item) => !mobileNav.some((mobile) => mobile.href === item.href && mobile.label === item.label));
  const [moreOpen, setMoreOpen] = useState(false);
  const publicPath = canRenderWithoutAccessCheck(pathname);
  if (pathname.startsWith("/onboarding/") || pathname.startsWith("/careers/") || pathname.startsWith("/apply/")) return children;
  if (publicPath && !access.email) return children;
  const adminViewMode = access.superAdmin ? (access.adminViewMode ?? "admin") : null;
  const onAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  if (access.superAdmin && (adminViewMode === "admin" || onAdminRoute)) {
    return (
      <div className="min-h-screen">
        <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
            <Image
              src="/blossom-logo.jpg"
              alt="Cherry blossom tree"
              width={48}
              height={48}
              className="h-12 w-12 rounded-2xl object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-[0.16em] text-copper">Blossom Payroll</p>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-display text-2xl text-pine-deep">Payroll</p>
                <span className="rounded-full bg-[#e7f1ff] px-2.5 py-1 text-xs font-medium text-pine">Super Admin</span>
              </div>
            </div>
            <FeedbackLink className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-sm text-pine-deep hover:underline sm:hidden" />
            <button
              type="button"
              className="min-h-11 shrink-0 rounded-full border border-line px-4 text-sm text-pine-deep"
              onClick={() => {
                void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                  window.location.href = "/signin";
                });
              }}
            >
              Sign out
            </button>
          </div>
          <SuperAdminHeaderSwitcher />
        </header>
        <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8"><WhatsNewNotice />{children}</main>
      </div>
    );
  }
  if (access.superAdmin && adminViewMode === "public") {
    return (
      <div className="min-h-screen">
        <SuperAdminViewBar />
        {children}
      </div>
    );
  }

  return (
    <>
      {access.superAdmin && (adminViewMode === "manager" || adminViewMode === "employee") ? (
        <SuperAdminViewBar />
      ) : null}
      {access.proxy ? (
        <div className="border-b border-[#f0d7a2] bg-[#fff6e4] px-4 py-3 text-sm text-ink">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <p>
              Acting as <span className="font-semibold">{access.proxy.targetName}</span>
              {" · "}
              employee ID {access.proxy.targetEmployeeId}
              {" · "}
              {access.proxy.targetRole}
            </p>
            <button
              type="button"
              className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-medium text-white"
              onClick={() => {
                void fetch("/api/proxy/stop", { method: "POST" }).then(() => {
                  window.location.href = "/maintenance/proxy";
                });
              }}
            >
              Stop proxying / Return to my account
            </button>
          </div>
        </div>
      ) : null}
      <div className="app-shell min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="hidden border-r border-line bg-pine-deep text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden">
        <Link href="/" className="flex items-center gap-3 px-5 py-6">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree"
            width={56}
            height={56}
            className="h-14 w-14 rounded-2xl object-cover"
          />
          <span>
            <span className="block text-xs uppercase tracking-[0.16em] text-[#ffd0e0]">Blossom</span>
            <span className="mt-1 block font-display text-2xl leading-none">Payroll</span>
          </span>
        </Link>
        <CompanyBadge />
        <nav className="grid min-h-0 flex-1 gap-1 overflow-y-auto px-3">
          {nav.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm ${
                  active ? "bg-white text-pine-deep" : "text-white/80 hover:bg-white/10"
                }`}
              >
                <Icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="shrink-0 px-6 py-4">
          <p className="text-xs leading-5 text-white/50">
            {access.role === "specialist"
              ? `${access.companyName} · payroll specialist. The company keeps ownership.`
              : access.role === "admin"
                ? `${access.companyName} · company admin`
                : access.role === "manager"
                  ? `${access.name} · manager`
                  : `${access.name} · personal access`}
          </p>
          <Link href="/whats-new" className="mt-2 block text-xs text-white/70 underline hover:text-white">
            What&apos;s new
          </Link>
          <button
            type="button"
            className="mt-3 min-h-11 rounded-full border border-white/20 px-4 text-sm text-white"
            onClick={() => {
              void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                window.location.href = "/signin";
              });
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <Link href="/" className="shrink-0">
            <Image
              src="/blossom-logo.jpg"
              alt="Cherry blossom tree"
              width={48}
              height={48}
              className="h-12 w-12 rounded-2xl object-cover"
            />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-[0.16em] text-copper">Blossom</p>
            <p className="font-display text-2xl text-pine-deep">Payroll</p>
            {access.firm ? <MobileCompanySwitch /> : <p className="text-xs text-muted">{access.companyName}</p>}
          </div>
          <button
            type="button"
            className="min-h-11 shrink-0 rounded-full border border-line px-3 text-sm text-pine-deep"
            onClick={() => {
              void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                window.location.href = "/signin";
              });
            }}
          >
            Sign out
          </button>
        </header>
        <main className="flex-1 px-4 py-5 pb-28 sm:px-6 lg:px-8 lg:py-8 lg:pb-8"><WhatsNewNotice />{children}</main>
        {moreOpen ? (
          <div className="fixed inset-x-3 bottom-20 z-40 rounded-3xl border border-line bg-card p-3 shadow-xl lg:hidden">
            <div className="grid grid-cols-2 gap-2">
              {moreNav.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className="flex min-h-12 items-center gap-2 rounded-2xl bg-paper px-3 text-sm"
                  >
                    <Icon size={16} />
                    {item.label}
                  </Link>
                );
              })}
              <FeedbackLink className="col-span-2 flex min-h-12 items-center gap-2 rounded-2xl bg-paper px-3 text-left text-sm text-pine-deep" />
              <Link
                href="/whats-new"
                onClick={() => setMoreOpen(false)}
                className="col-span-2 flex min-h-12 items-center gap-2 rounded-2xl bg-paper px-3 text-sm text-pine-deep"
              >
                What&apos;s new
              </Link>
            </div>
          </div>
        ) : null}
        <nav data-app-bottom-nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur lg:hidden">
          <ul className="grid grid-cols-5">
            {mobileNav.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl text-[11px] ${
                      active ? "bg-pine text-white" : "text-muted"
                    }`}
                  >
                    <Icon size={18} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => setMoreOpen((open) => !open)}
                className={`flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-2xl text-[11px] ${
                  moreOpen || moreNav.some((item) => isActive(pathname, item.href)) ? "bg-pine text-white" : "text-muted"
                }`}
              >
                More
              </button>
            </li>
          </ul>
        </nav>
        <InstallPrompt />
      </div>
    </div>
    </>
  );
}

function MobileCompanySwitch() {
  const access = useAccess();
  const [companies, setCompanies] = useState<Array<{ id: number; name: string }>>([]);

  useEffect(() => {
    api<{ companies: Array<{ id: number; name: string }> }>("/api/companies")
      .then((result) => setCompanies(result.companies))
      .catch(() => setCompanies([]));
  }, [access.companyId]);

  return (
    <label className="mt-1 block text-xs text-muted">
      Client company
      <select
        className="mt-1 min-h-11 w-full rounded-2xl border border-line bg-white px-3 text-sm text-ink"
        value={access.companyId ?? ""}
        onChange={(event) => {
          const companyId = Number(event.target.value);
          void api("/api/firm/active", { method: "POST", body: JSON.stringify({ companyId }) }).then(() => {
            window.location.reload();
          });
        }}
      >
        {companies.map((company) => (
          <option key={company.id} value={company.id}>
            {company.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function CompanyBadge() {
  const access = useAccess();
  const [companies, setCompanies] = useState<Array<{ id: number; name: string }>>([]);

  useEffect(() => {
    if (!access.firm) return;
    api<{ companies: Array<{ id: number; name: string }> }>("/api/companies")
      .then((result) => setCompanies(result.companies))
      .catch(() => setCompanies([]));
  }, [access.firm, access.companyId]);

  if (!access.companyName) return null;
  if (!access.firm) {
    return <p className="px-6 pb-4 text-xs text-white/60">{access.companyName}</p>;
  }
  return (
    <label className="mx-4 mb-4 block text-xs text-white/70">
      Client company
      <select
        className="mt-1 min-h-11 w-full rounded-2xl border border-white/20 bg-white/10 px-3 text-sm text-white"
        value={access.companyId ?? ""}
        onChange={(event) => {
          const companyId = Number(event.target.value);
          void api("/api/firm/active", { method: "POST", body: JSON.stringify({ companyId }) }).then(() => {
            window.location.reload();
          });
        }}
      >
        {companies.map((company) => (
          <option key={company.id} value={company.id} className="text-ink">
            {company.name}
          </option>
        ))}
      </select>
    </label>
  );
}
