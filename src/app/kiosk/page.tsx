"use client";

import { useEffect, useState } from "react";
import { ManagerOnly } from "@/components/AccessProvider";
import { ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";

type KioskEmployee = {
  employeeId: number;
  name: string;
  role: string;
  clockedIn: boolean;
  onMeal: boolean;
  onBreak: boolean;
  payPeriod: { start: string; end: string };
  recentPunches: Array<{ work_date: string; punch_type: string; punched_at: string }>;
};

export default function KioskPage() {
  return (
    <ManagerOnly>
      <KioskDesk />
    </ManagerOnly>
  );
}

function KioskDesk() {
  const [companyName, setCompanyName] = useState("Blossom Payroll Kiosk");
  const [hasGeofence, setHasGeofence] = useState(false);
  const [requireGeofence, setRequireGeofence] = useState(false);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number; accuracyMeters: number } | null>(null);
  const [geoNote, setGeoNote] = useState("");
  const [nowText, setNowText] = useState("");

  const [pin, setPin] = useState("");
  const [employee, setEmployee] = useState<KioskEmployee | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [decision, setDecision] = useState<"approved" | "denied">("approved");
  const [denialReason, setDenialReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");

  useEffect(() => {
    const tick = () =>
      setNowText(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    api<{ companyName: string; hasGeofence: boolean }>("/api/kiosk")
      .then((res) => {
        setCompanyName(res.companyName);
        setHasGeofence(res.hasGeofence);
      })
      .catch(() => {});
  }, []);

  function captureLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoNote("Browser geolocation unavailable on this device.");
      return;
    }
    setGeoNote("Verifying tablet GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
        });
        setGeoNote(`GPS locked (±${Math.round(pos.coords.accuracy)}m)`);
      },
      () => setGeoNote("Location permission denied."),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function pressDigit(d: string) {
    setError("");
    setConfirmation("");
    if (pin.length < 6) setPin((p) => p + d);
  }

  async function lookupPin() {
    if (pin.length < 4) {
      setError("Enter your 4-to-6 digit clock PIN.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<{ employee: KioskEmployee }>("/api/kiosk", {
        method: "POST",
        body: JSON.stringify({ mode: "lookup", pin }),
      });
      setEmployee(res.employee);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PIN not recognized.");
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  async function submitPunch(action: "clock_in" | "clock_out") {
    if (!employee) return;
    setBusy(true);
    setError("");
    try {
      const res = await api<{ name: string; action: string; clockedIn: boolean }>("/api/kiosk", {
        method: "POST",
        body: JSON.stringify({
          mode: "punch",
          pin,
          action,
          timesheetDecision: action === "clock_in" ? decision : undefined,
          denialReason: action === "clock_in" && decision === "denied" ? denialReason : undefined,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          accuracyMeters: coords?.accuracyMeters ?? null,
          requireGeofence,
        }),
      });
      setConfirmation(
        res.action === "clock_in"
          ? `${res.name} clocked IN successfully.`
          : `${res.name} clocked OUT successfully.`,
      );
      setEmployee(null);
      setReviewOpen(false);
      setDenialReason("");
      setPin("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record kiosk punch.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="rounded-[2rem] border border-line bg-pine-deep p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-200">
              Wall-Tablet Time-Clock Kiosk
            </p>
            <h1 className="mt-1 font-display text-3xl">{companyName}</h1>
          </div>
          <div className="text-right">
            <p className="font-mono text-3xl font-bold">{nowText || "--:--:--"}</p>
            <div className="mt-1 flex flex-wrap items-center justify-end gap-2 text-xs">
              {hasGeofence ? (
                <label className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1">
                  <input
                    type="checkbox"
                    checked={requireGeofence}
                    onChange={(e) => {
                      setRequireGeofence(e.target.checked);
                      if (e.target.checked && !coords) captureLocation();
                    }}
                  />
                  Require GPS Geofence
                </label>
              ) : null}
              <button
                type="button"
                onClick={captureLocation}
                className="rounded-full border border-white/30 px-3 py-1 text-white hover:bg-white/10"
              >
                {geoNote || "Verify Tablet GPS"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6">
        <ErrorBanner message={error} />
        {confirmation ? (
          <p className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-base font-semibold text-emerald-900">
            {confirmation}
          </p>
        ) : null}
      </div>

      {!employee ? (
        <div className="mx-auto max-w-md rounded-3xl border border-line bg-white p-6 text-center shadow-sm">
          <p className="text-sm font-medium text-muted">Enter Your Employee Clock PIN</p>
          <div className="mt-3 rounded-2xl border border-line bg-paper py-4 font-mono text-3xl tracking-[0.4em] text-pine-deep">
            {pin ? "•".repeat(pin.length) : "----"}
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => pressDigit(d)}
                className="min-h-16 rounded-2xl border border-line bg-paper text-2xl font-bold text-pine-deep hover:bg-sky-50"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setPin("");
                setError("");
              }}
              className="min-h-16 rounded-2xl border border-line bg-white text-sm font-semibold text-muted hover:bg-paper"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => pressDigit("0")}
              className="min-h-16 rounded-2xl border border-line bg-paper text-2xl font-bold text-pine-deep hover:bg-sky-50"
            >
              0
            </button>
            <button
              type="button"
              disabled={busy || pin.length < 4}
              onClick={lookupPin}
              className="min-h-16 rounded-2xl bg-pine text-sm font-bold text-white disabled:opacity-45"
            >
              {busy ? "..." : "Next"}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-line bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl text-pine-deep">{employee.name}</h2>
              <p className="text-sm text-muted">
                {employee.role} · Currently{" "}
                <strong>{employee.clockedIn ? "Clocked In" : "Clocked Out"}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEmployee(null);
                setReviewOpen(false);
                setPin("");
              }}
              className="rounded-full border border-line px-4 py-2 text-sm text-pine-deep"
            >
              Switch Employee
            </button>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy || employee.clockedIn}
              onClick={() => {
                setDecision("approved");
                setDenialReason("");
                setReviewOpen(true);
              }}
              className="min-h-20 rounded-3xl bg-emerald-600 px-6 text-xl font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clock In
            </button>
            <button
              type="button"
              disabled={busy || !employee.clockedIn}
              onClick={() => submitPunch("clock_out")}
              className="min-h-20 rounded-3xl bg-red-800 px-6 text-xl font-bold text-white shadow-sm hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clock Out
            </button>
          </div>

          {reviewOpen ? (
            <div className="mt-6 rounded-3xl border-2 border-pine bg-paper p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-copper">
                Mandatory Timesheet Verification
              </p>
              <h3 className="mt-1 font-display text-xl text-pine-deep">
                Review Pay Period ({employee.payPeriod.start} to {employee.payPeriod.end})
              </h3>
              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setDecision("approved")}
                  className={
                    decision === "approved"
                      ? "flex-1 rounded-2xl bg-emerald-600 py-3 text-sm font-bold text-white"
                      : "flex-1 rounded-2xl border border-line bg-white py-3 text-sm font-semibold text-pine-deep"
                  }
                >
                  Approve Timesheet
                </button>
                <button
                  type="button"
                  onClick={() => setDecision("denied")}
                  className={
                    decision === "denied"
                      ? "flex-1 rounded-2xl bg-red-800 py-3 text-sm font-bold text-white"
                      : "flex-1 rounded-2xl border border-line bg-white py-3 text-sm font-semibold text-pine-deep"
                  }
                >
                  Deny Timesheet
                </button>
              </div>
              {decision === "denied" ? (
                <label className="mt-3 block text-sm font-medium text-pine-deep">
                  Reason for Denial (required)
                  <textarea
                    value={denialReason}
                    onChange={(e) => setDenialReason(e.target.value)}
                    rows={2}
                    placeholder="Describe the missing or incorrect punch"
                    className="mt-1 w-full rounded-2xl border border-line bg-white px-3.5 py-2 text-sm text-pine-deep"
                  />
                </label>
              ) : null}
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewOpen(false)}
                  className="rounded-xl border border-line bg-white px-4 py-2 text-sm text-pine-deep"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submitPunch("clock_in")}
                  className="rounded-xl bg-pine px-5 py-2.5 text-sm font-bold text-white"
                >
                  Confirm &amp; Clock In
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
