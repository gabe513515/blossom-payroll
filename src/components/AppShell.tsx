"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AccessProvider, canRunPayroll, useAccess } from "@/components/AccessProvider";
import { OPEN_FEEDBACK_EVENT } from "@/components/FeedbackBox";
import { FeedbackLink } from "@/components/FeedbackLink";
import { MessageCircleHeart } from "lucide-react";
import { InstallPrompt } from "@/components/InstallPrompt";
import { SuperAdminHeaderSwitcher, SuperAdminViewBar } from "@/components/SuperAdminViewBar";
import { WhatsNewNotice } from "@/components/WhatsNewNotice";
import { MfaEnrollmentBanner } from "@/components/MfaEnrollmentBanner";
import { api } from "@/lib/api";
import { canRenderWithoutAccessCheck } from "@/lib/public-paths";
import {
  Banknote,
  LogOut,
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

type NavItem = { href: string; label: string; shortLabel?: string; icon: typeof Home };

function isActive(pathname: string, href: string) {
  const path = href.split("#")[0];
  if (path === "/") return pathname === "/";
  if (path === "/maintenance") return pathname === "/maintenance";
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
        { href: "/schedule", label: "Timesheet Manager", shortLabel: "Schedule", icon: CalendarDays },
        { href: "/timesheets", label: "Hours", icon: ClipboardCheck },
        { href: "/timesheet-analytics", label: "Timesheet Analytics", shortLabel: "Analytics", icon: BarChart3 },
        { href: "/pto", label: "PTO", icon: CalendarOff },
        { href: "/payroll", label: "Payroll", icon: Banknote },
        { href: "/garnishments", label: "Garnishments", icon: Landmark },
        { href: "/pos", label: "POS & Inventory", icon: ShoppingBag },
        { href: "/templates", label: "Templates", icon: ClipboardList },
        { href: "/benefits#retirement", label: "401(k)", icon: Landmark },
        { href: "/hiring", label: "Hiring", icon: UserPlus },
        { href: "/directory", label: "People", icon: Users },
        { href: "/corrective-actions", label: "Corrective Actions", shortLabel: "Actions", icon: ShieldAlert },
        { href: "/maintenance", label: "Maintenance", shortLabel: "Maintain", icon: Wrench },
        { href: "/maintenance/proxy", label: "Proxy & Delegates", shortLabel: "Proxy", icon: Users },
        { href: "/company", label: "Company", icon: Briefcase },
        { href: "/invites", label: "Invites", icon: Mail },
        ...(access.firm ? [{ href: "/clients", label: "Clients", icon: Building2 }] : []),
        { href: "/benefits", label: "Benefits", icon: HeartHandshake },
        { href: "/policies", label: "HR", icon: BookOpen },
        { href: "/stats", label: "Labor", icon: BarChart3 },
        { href: "/audit", label: "Audit", icon: ClipboardCheck },
        { href: "/compliance", label: "Compliance", shortLabel: "Legal", icon: ShieldAlert },
        { href: "/security", label: "Security", icon: Users },
      ]
    : manager
      ? [
          { href: "/", label: "Home", icon: Home },
          { href: "/schedule", label: "Timesheet Manager", shortLabel: "Schedule", icon: CalendarDays },
          { href: "/timesheets", label: "Hours", icon: ClipboardCheck },
          { href: "/timesheet-analytics", label: "Timesheet Analytics", shortLabel: "Analytics", icon: BarChart3 },
          { href: "/pto", label: "PTO", icon: CalendarOff },
          { href: "/hiring", label: "Hiring", icon: UserPlus },
          { href: "/directory", label: "People", icon: Users },
          { href: "/corrective-actions", label: "Corrective Actions", shortLabel: "Actions", icon: ShieldAlert },
          { href: "/maintenance", label: "Maintenance", shortLabel: "Maintain", icon: Wrench },
          { href: "/maintenance/proxy", label: "Proxy & Delegates", shortLabel: "Proxy", icon: Users },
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
          { href: "/clock", label: "Clock", icon: Clock },
          { href: "/my-hr", label: "My HR", icon: Briefcase },
          { href: payHref, label: "My Pay", icon: Banknote },
          { href: "/schedule", label: "My Schedule", shortLabel: "Schedule", icon: CalendarDays },
          { href: "/benefits", label: "Benefits", icon: HeartHandshake },
          { href: "/security", label: "My Security", shortLabel: "Security", icon: Users },
        ];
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
        <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8"><WhatsNewNotice /><MfaEnrollmentBanner />{children}</main>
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
      <div className="app-shell flex h-dvh overflow-hidden">
      <aside data-app-side-nav className="flex h-full w-16 shrink-0 flex-col overflow-hidden border-r border-line bg-pine-deep text-white lg:w-[260px]">
        <Link href="/" className="flex items-center justify-center gap-3 px-1.5 py-2.5 lg:justify-start lg:px-5 lg:py-6">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree"
            width={56}
            height={56}
            className="h-9 w-9 rounded-xl object-cover lg:h-14 lg:w-14"
          />
          <span className="hidden lg:block">
            <span className="block text-xs uppercase tracking-[0.16em] text-[#ffd0e0]">Blossom</span>
            <span className="mt-1 block font-display text-2xl leading-none">Payroll</span>
          </span>
        </Link>
        <div className="hidden lg:block">
          <CompanyBadge />
        </div>
        <nav className="grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto px-1 lg:gap-1 lg:px-3" aria-label="Main">
          {nav.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1.5 text-center text-[10px] leading-tight lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-2xl lg:px-3 lg:py-2 lg:text-left lg:text-sm ${
                  active ? "bg-white text-pine-deep" : "text-white/80 hover:bg-white/10"
                }`}
              >
                <Icon size={18} />
                <span className="lg:hidden">{item.shortLabel ?? item.label}</span>
                <span className="hidden lg:inline">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="shrink-0 px-1.5 pb-3 pt-2 lg:px-6 lg:py-4">
          <p className="hidden text-xs leading-5 text-white/50 lg:block">
            {access.role === "specialist"
              ? `${access.companyName} · payroll specialist. The company keeps ownership.`
              : access.role === "admin"
                ? `${access.companyName} · company admin`
                : access.role === "manager"
                  ? `${access.name} · manager`
                  : `${access.name} · personal access`}
          </p>
          <Link href="/whats-new" className="mt-2 hidden text-xs text-white/70 underline hover:text-white lg:block">
            What&apos;s new
          </Link>
          <button
            type="button"
            aria-label="Feedback"
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-white/20 text-white lg:hidden"
            onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))}
          >
            <MessageCircleHeart size={16} />
          </button>
          <button
            type="button"
            aria-label="Sign out"
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-white/20 px-1 text-white lg:mt-3 lg:w-auto lg:px-4 lg:text-sm"
            onClick={() => {
              void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                window.location.href = "/signin";
              });
            }}
          >
            <LogOut size={16} className="lg:hidden" />
            <span className="hidden lg:inline">Sign out</span>
          </button>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <main className="min-w-0 flex-1 overflow-y-auto px-3 py-3 pb-20 lg:px-8 lg:py-8 lg:pb-8"><WhatsNewNotice /><MfaEnrollmentBanner />{children}</main>
        <InstallPrompt />
      </div>
    </div>
    </>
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
