"use client";

import { useEffect, useState } from "react";
import { readPosOfflineQueue } from "@/lib/pos-offline-queue";

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);

  useEffect(() => {
    const sync = () => {
      setOffline(!navigator.onLine);
      setQueuedCount(readPosOfflineQueue().length);
    };
    sync();
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  if (!offline && queuedCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      className="print-hidden sticky top-0 z-50 border-b border-alert/30 bg-alert px-4 py-2 text-center text-xs font-medium text-white"
    >
      {offline
        ? "You're offline. Reconnect to Wi-Fi before recording POS card sales, clocking in/out, or running payroll."
        : `${queuedCount} offline POS sale${queuedCount === 1 ? "" : "s"} waiting in the sync queue — open POS and tap Retry Sync.`}
    </div>
  );
}
