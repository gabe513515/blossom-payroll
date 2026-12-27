"use client";

import Link from "next/link";
import { useAccess } from "@/components/AccessProvider";

export function MfaEnrollmentBanner() {
  const access = useAccess();
  if (access.role !== "admin" && access.role !== "specialist" && !access.superAdmin) return null;
  return (
    <div className="mb-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm">
      High-privilege payroll accounts should turn on authenticator or email two-factor authentication.{" "}
      <Link href="/security" className="font-semibold text-pine underline">
        Open Security
      </Link>
    </div>
  );
}
