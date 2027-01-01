"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
  Menu,
  X,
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
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get("ref")?.trim();
      if (ref) {
        window.localStorage.setItem("blossom_ref", ref);
        document.cookie = `blossom_ref=${encodeURIComponent(ref)}; path=/; max-age=2592000; samesite=lax`;
      }
    } catch {
      /* ignore storage errors */
    }
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerCloseRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);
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
        { href: "/expenses", label: "Expenses", icon: CreditCard },
        { href: "/payroll", label: "Payroll", icon: Banknote },
        { href: "/garnishments", label: "Garnishments", icon: Landmark },
        { href: "/pos", label: "POS & Inventory", icon: ShoppingBag },
        { href: "/templates", label: "Templates", icon: ClipboardList },
        { href: "/benefits#retirement", label: "401(k)", icon: Landmark },
        { href: "/hiring", label: "Hiring", icon: UserPlus },
        { href: "/directory", label: "People", icon: Users },
        { href: "/migration", label: "CSV Migration", shortLabel: "Import", icon: ClipboardList },
        { href: "/kiosk", label: "Time Kiosk", shortLabel: "Kiosk", icon: Clock },
        { href: "/contractors/international", label: "Global Contractors", shortLabel: "Global", icon: Landmark },
        { href: "/corrective-actions", label: "Corrective Actions", shortLabel: "Actions", icon: ShieldAlert },
        { href: "/maintenance", label: "Maintenance", shortLabel: "Maintain", icon: Wrench },
        { href: "/maintenance/proxy", label: "Proxy & Delegates", shortLabel: "Proxy", icon: Users },
        { href: "/company", label: "Company", icon: Briefcase },
        { href: "/invites", label: "Invites", icon: Mail },
        { href: "/referrals", label: "Referrals", icon: HeartHandshake },
        ...(access.firm ? [{ href: "/partner", label: "Partner Portal", shortLabel: "Partner", icon: Building2 }, { href: "/clients", label: "Clients", icon: Building2 }] : []),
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
          { href: "/expenses", label: "Expenses", icon: CreditCard },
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
          { href: "/expenses", label: "Expenses", icon: CreditCard },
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
          <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2 md:gap-3 md:px-6 md:py-3">
            <Image
              src="/blossom-logo.jpg"
              alt="Cherry blossom tree"
              width={48}
              height={48}
              className="h-9 w-9 shrink-0 rounded-xl object-cover md:h-12 md:w-12 md:rounded-2xl"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] uppercase tracking-[0.16em] text-pine">Blossom Payroll</p>
              <div className="flex min-w-0 items-center gap-2">
                <p className="truncate font-display text-xl text-pine-deep md:text-2xl">Payroll</p>
                <span className="hidden rounded-full bg-[#e7f1ff] px-2.5 py-1 text-xs font-medium text-pine md:inline">Super Admin</span>
              </div>
            </div>
            <SuperAdminHeaderSwitcher />
            <FeedbackLink className="hidden min-h-11 shrink-0 items-center rounded-full px-2 text-sm text-pine-deep hover:underline" />
            <button
              type="button"
              className="min-h-11 shrink-0 rounded-full border border-line px-3 text-sm text-pine-deep md:px-4"
              onClick={() => {
                void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                  window.location.href = "/signin";
                });
              }}
            >
              Sign out
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8"><WhatsNewNotice /><MfaEnrollmentBanner />{children}</main>
      </div>
    );
  }
  if (access.superAdmin && adminViewMode === "public") {
    return (
      <div className="min-h-screen" data-super-admin-public>
        <SuperAdminViewBar placement="floating" />
        {children}
      </div>
    );
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden">
      {access.proxy ? (
        <div className="border-b border-line bg-[#eef4ff] px-4 py-3 text-sm text-ink">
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
      <div className="app-shell flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
      <header
        data-mobile-top-bar
        className="flex h-[52px] shrink-0 items-center gap-2 border-b border-white/10 bg-pine-deep px-2 text-white md:hidden"
      >
        <button
          ref={menuButtonRef}
          type="button"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="app-mobile-drawer"
          className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-white hover:bg-white/10"
          onClick={() => setMenuOpen(true)}
        >
          <Menu size={22} aria-hidden="true" />
          <span>Menu</span>
        </button>
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-2">
          <Image
            src="/blossom-logo.jpg"
            alt=""
            width={32}
            height={32}
            className="hidden h-8 w-8 shrink-0 rounded-lg object-cover min-[420px]:block"
          />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold leading-tight">
              {access.companyName || access.name || "Blossom Payroll"}
            </span>
            <span className="block truncate text-[10px] uppercase tracking-[0.12em] text-[#d6e6ff]">Blossom Payroll</span>
          </span>
        </Link>
        {access.superAdmin && (adminViewMode === "manager" || adminViewMode === "employee") ? (
          <SuperAdminViewBar placement="inline" />
        ) : null}
      </header>

      {menuOpen ? (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-40 bg-[#0f2744]/55 md:hidden"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      <aside
        id="app-mobile-drawer"
        data-app-side-nav
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[82vw] flex-col overflow-hidden border-r border-line bg-pine-deep text-white shadow-2xl transition-transform duration-200 ease-out md:static md:z-auto md:h-full md:w-[188px] md:max-w-none md:shrink-0 md:translate-x-0 md:shadow-none lg:w-[260px] ${
          menuOpen ? "translate-x-0" : "max-md:invisible max-md:-translate-x-full"
        }`}
      >
        <button
          ref={drawerCloseRef}
          type="button"
          aria-label="Close menu"
          className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 md:hidden"
          onClick={() => {
            setMenuOpen(false);
            menuButtonRef.current?.focus();
          }}
        >
          <X size={22} aria-hidden="true" />
        </button>
        {access.superAdmin && (adminViewMode === "manager" || adminViewMode === "employee") ? (
          <SuperAdminViewBar placement="sidebar" />
        ) : null}
        <Link href="/" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 px-3 py-4 pr-14 md:pr-3 lg:px-5 lg:py-6">
          <Image
            src="/blossom-logo.jpg"
            alt="Cherry blossom tree"
            width={56}
            height={56}
            className="h-10 w-10 rounded-xl object-cover lg:h-14 lg:w-14"
          />
          <span>
            <span className="block text-[10px] uppercase tracking-[0.16em] text-[#d6e6ff] lg:text-xs">Blossom</span>
            <span className="mt-1 block font-display text-lg leading-none lg:text-2xl">Payroll</span>
          </span>
        </Link>
        <div>
          <CompanyBadge />
        </div>
        <nav className="grid min-h-0 flex-1 content-start gap-1 overflow-y-auto px-2 lg:px-3" aria-label="Main">
          {nav.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className={`flex min-h-11 items-center gap-2 rounded-2xl px-2 py-2 text-left text-sm lg:gap-3 lg:px-3 ${
                  active ? "bg-white text-pine-deep" : "text-white/80 hover:bg-white/10"
                }`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="shrink-0 px-3 pb-3 pt-2 lg:px-6 lg:py-4">
          <p className="text-xs leading-5 text-white/50">
            {access.role === "specialist"
              ? `${access.companyName} · payroll specialist. The company keeps ownership.`
              : access.role === "admin"
                ? `${access.companyName} · company admin`
                : access.role === "manager"
                  ? `${access.name} · manager`
                  : `${access.name} · personal access`}
          </p>
          <Link href="/whats-new" onClick={() => setMenuOpen(false)} className="mt-2 block text-xs text-white/70 underline hover:text-white">
            What&apos;s new
          </Link>
          <button
            type="button"
            aria-label="Feedback"
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-white/20 px-3 text-sm text-white lg:hidden"
            onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT))}
          >
            <MessageCircleHeart size={16} />
            Feedback
          </button>
          <button
            type="button"
            aria-label="Sign out"
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-white/20 px-3 text-sm text-white lg:mt-3 lg:w-auto lg:px-4"
            onClick={() => {
              void fetch("/api/auth/logout", { method: "POST" }).then(() => {
                window.location.href = "/signin";
              });
            }}
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <main className="min-w-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-3 py-3 pb-20 sm:px-4 lg:px-8 lg:py-8 lg:pb-8"><WhatsNewNotice /><MfaEnrollmentBanner />{children}</main>
        <InstallPrompt />
      </div>
    </div>
    </div>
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
