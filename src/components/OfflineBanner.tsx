"use client";

import { useEffect, useState } from "react";

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    return () => {
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      className="print-hidden sticky top-0 z-50 border-b border-alert/30 bg-alert px-4 py-2 text-center text-xs font-medium text-white"
    >
      You&apos;re offline. Reconnect to Wi-Fi before recording POS card sales, clocking in/out, or running payroll.
    </div>
  );
}
