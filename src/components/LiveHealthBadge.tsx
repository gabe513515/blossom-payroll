"use client";

import { useEffect, useState } from "react";

type HealthState =
  | { status: "checking" }
  | { status: "ok"; latencyMs: number; checkedAt: string }
  | { status: "degraded"; checkedAt: string };

export function LiveHealthBadge() {
  const [health, setHealth] = useState<HealthState>({ status: "checking" });

  useEffect(() => {
    let active = true;
    const start = performance.now();
    fetch("/api/health", { cache: "no-store" })
      .then((res) => {
        if (!active) return;
        const latencyMs = Math.max(1, Math.round(performance.now() - start));
        const checkedAt = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        if (res.ok) setHealth({ status: "ok", latencyMs, checkedAt });
        else setHealth({ status: "degraded", checkedAt });
      })
      .catch(() => {
        if (!active) return;
        setHealth({
          status: "degraded",
          checkedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        });
      });
    return () => {
      active = false;
    };
  }, []);

  if (health.status === "checking") {
    return (
      <div className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-xs font-medium text-pine-deep">
        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
        Checking live system health (/api/health)...
      </div>
    );
  }

  if (health.status === "ok") {
    return (
      <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900">
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
        All Systems Operational ({health.latencyMs}ms via /api/health · {health.checkedAt})
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
      <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
      Health probe degraded ({health.checkedAt})
    </div>
  );
}
