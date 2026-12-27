"use client";

import Link from "next/link";
import { useAccess } from "@/components/AccessProvider";

export function MfaEnrollmentBanner() {
  const access = useAccess();
  if (access.role !== "admin" && access.role !== "specialist" && !access.superAdmin) return null;
  return (
    <div className="mb-2 rounded-2xl border border-line bg-white px-3 py-1.5 text-xs leading-5 md:mb-4 md:px-4 md:py-3 md:text-sm">
      High-privilege payroll accounts should turn on authenticator or email two-factor authentication.{" "}
      <Link href="/security" className="font-semibold text-pine underline">
        Open Security
      </Link>
    </div>
  );
}
