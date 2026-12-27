"use client";

import { useEffect, useState } from "react";
import { Badge, Button, ErrorBanner, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";

type Alert = {
  id: number;
  fromName: string;
  subject: string;
  alertType: string;
  detail: string;
  read: boolean;
  createdAt: string;
};

type Inbox = { unreadCount: number; alerts: Alert[] };

function formatWhen(value: string) {
  const date = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export default function NotificationsPage() {
  const [data, setData] = useState<Inbox | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  async function load() {
    const result = await api<Inbox>("/api/notifications");
    setData(result);
    setError("");
  }

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load notifications."));
  }, []);

  async function openAlert(alert: Alert) {
    setOpenId(alert.id);
    if (!alert.read) {
      try {
        const result = await api<Inbox>(`/api/notifications/${alert.id}`, {
          method: "PATCH",
          body: JSON.stringify({ read: true }),
        });
        setData(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not mark that alert read.");
      }
    }
  }

  async function setRead(id: number, read: boolean) {
    try {
      setData(await api<Inbox>(`/api/notifications/${id}`, { method: "PATCH", body: JSON.stringify({ read }) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update that alert.");
    }
  }

  async function dismiss(id: number) {
    try {
      setData(await api<Inbox>(`/api/notifications/${id}`, { method: "DELETE" }));
      if (openId === id) setOpenId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not dismiss that alert.");
    }
  }

  const open = data?.alerts.find((alert) => alert.id === openId) ?? null;

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description="Schedule changes and other alerts for your account. Open a message to read the exact change."
      />
      <ErrorBanner message={error} />
      <section className="rounded-3xl border border-line bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl text-pine-deep">Inbox</h2>
          <Badge tone={(data?.unreadCount ?? 0) > 0 ? "warn" : "good"}>
            {data ? `${data.unreadCount} unread` : "Loading"}
          </Badge>
        </div>
        {data && data.alerts.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No alerts right now. Schedule changes will land here.</p>
        ) : (
          <ul className="mt-4 grid gap-2">
            {(data?.alerts ?? []).map((alert) => (
              <li key={alert.id}>
                <button
                  type="button"
                  onClick={() => void openAlert(alert)}
                  className={`w-full rounded-2xl border px-3 py-3 text-left ${
                    alert.read ? "border-line bg-paper" : "border-pine bg-[#e7f1ff]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-pine-deep">{alert.subject}</p>
                    <Badge tone={alert.read ? "neutral" : "warn"}>{alert.read ? "Read" : "Unread"}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    From {alert.fromName} · {formatWhen(alert.createdAt)} · {alert.alertType}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open ? (
        <section className="rounded-3xl border border-line bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">{open.alertType}</p>
          <h2 className="mt-1 font-display text-2xl text-pine-deep">{open.subject}</h2>
          <p className="mt-2 text-sm text-muted">
            From {open.fromName} · {formatWhen(open.createdAt)}
          </p>
          <p className="mt-4 text-sm leading-6 text-ink">{open.detail}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void setRead(open.id, !open.read)}>
              {open.read ? "Mark unread" : "Mark read"}
            </Button>
            <Button variant="danger" onClick={() => void dismiss(open.id)}>
              Dismiss
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
