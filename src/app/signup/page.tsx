"use client";

import { useEffect } from "react";
import { SignInScreen } from "@/components/SignInScreen";

export default function SignUpPage() {
  useEffect(() => {
    fetch("/api/me")
      .then((response) => {
        if (response.ok) window.location.replace("/");
      })
      .catch(() => undefined);
  }, []);
  return <SignInScreen initialMode="signup" />;
}
