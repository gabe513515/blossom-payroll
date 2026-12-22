"use client";

import { useEffect } from "react";
import { SignInScreen } from "@/components/SignInScreen";

export default function SignUpPage() {
  useEffect(() => {
    fetch("/api/me")
      .then(async (response) => {
        if (!response.ok) return;
        const me = (await response.json().catch(() => ({}))) as { superAdmin?: boolean; signedOut?: boolean; email?: string };
        if (me.signedOut || !me.email) return;
        window.location.replace(me.superAdmin ? "/admin" : "/");
      })
      .catch(() => undefined);
  }, []);
  return <SignInScreen initialMode="signup" />;
}
