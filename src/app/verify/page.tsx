"use client";

import { useEffect } from "react";

export default function VerifyPage() {
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    window.location.replace(`/api/auth/verify?token=${encodeURIComponent(token)}`);
  }, []);
  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4">
      <p className="text-sm text-muted">Confirming this email…</p>
    </main>
  );
}
