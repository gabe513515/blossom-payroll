"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui";
import { useAccess } from "@/components/AccessProvider";

type PunchState = {
  lastPunch: string | null;
  clockedIn: boolean;
  onMeal: boolean;
  onBreak: boolean;
};

type TimekeepingConfig = {
  geofenceRequired: boolean;
};

export function ClockPanel({ large = false, onPunch }: { large?: boolean; onPunch?: () => void }) {
  const [state, setState] = useState<PunchState | null>(null);
  const [mealCopy, setMealCopy] = useState("");
  const [geofenceRequired, setGeofenceRequired] = useState(false);
  const [gpsNoticeAcknowledged, setGpsNoticeAcknowledged] = useState(true);
  const [error, setError] = useState("");
  const [locationNote, setLocationNote] = useState("");
  const [busy, setBusy] = useState(false);
  const access = useAccess();
  const linkedToEmployee = access.employeeId != null;

  async function load() {
    try {
      const result = await api<{
        state: PunchState;
        mealCopy: string;
        config?: TimekeepingConfig;
        gpsNoticeAcknowledged?: boolean;
      }>("/api/punches");
      setState(result.state);
      setMealCopy(result.mealCopy);
      setGeofenceRequired(Boolean(result.config?.geofenceRequired));
      setGpsNoticeAcknowledged(Boolean(result.gpsNoticeAcknowledged));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load clock status.");
    }
  }

  useEffect(() => {
    if (!linkedToEmployee) {
      // Same message /api/punches returns (400) for sign-ins without an employee record, without making the request.
      setError("This sign-in is not linked to an employee record.");
      return;
    }
    void load();
  }, [linkedToEmployee]);

  async function acknowledgeGpsNotice() {
    await api("/api/punches/gps-notice", { method: "POST", body: JSON.stringify({}) });
    setGpsNoticeAcknowledged(true);
  }

  async function punch(punchType: string) {
    setBusy(true);
    setError("");
    try {
      if (geofenceRequired && !gpsNoticeAcknowledged && (punchType === "clock_in" || punchType === "clock_out")) {
        throw new Error("Acknowledge the location notice before clocking in or out.");
      }
      const needsLocation = punchType === "clock_in" || punchType === "clock_out";
      let coords: { latitude: number; longitude: number; accuracyMeters: number } | null = null;
      if (needsLocation) {
        coords = await readLocation();
      }
      await api("/api/punches", {
        method: "POST",
        body: JSON.stringify({ punchType, ...(coords ?? {}) }),
      });
      await load();
      onPunch?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record that punch.");
    } finally {
      setBusy(false);
    }
  }

  async function readLocation(): Promise<{ latitude: number; longitude: number; accuracyMeters: number }> {
    if (!navigator.geolocation) {
      setLocationNote("This device cannot share location. Clock-in and clock-out need location. Pay stubs, the handbook, schedule, and policies stay available.");
      throw new Error("Location is required to clock in or clock out.");
    }
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocationNote("");
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: position.coords.accuracy,
          });
        },
        () => {
          setLocationNote(
            "Location permission is needed only for clock-in and clock-out so the company can confirm you are at the worksite. Pay stubs, the handbook, schedule, and policies stay available if you deny location.",
          );
          reject(new Error("Location is required to clock in or clock out."));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    });
  }

  if (!state && !error) return null;

  return (
    <section className="mb-5 rounded-3xl border border-line bg-card p-4">
      <h2 className="font-medium">Clock</h2>
      <p className="mt-1 text-sm text-muted">
        Punches use the server clock. Overnight shifts that end after midnight are supported. {mealCopy}
      </p>
      {geofenceRequired ? (
        <div className="mt-3 rounded-2xl bg-paper p-3 text-sm leading-6">
          <p>
            Location capture is on for this company. GPS coordinates are recorded at clock-in and clock-out for attendance
            verification. Location is not collected to view pay stubs, schedules, or policies.
          </p>
          {!gpsNoticeAcknowledged ? (
            <label className="mt-2 flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1"
                onChange={(event) => {
                  if (event.target.checked) void acknowledgeGpsNotice().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save the location notice."));
                }}
              />
              I understand that GPS coordinates are recorded at punch time for attendance verification.
            </label>
          ) : (
            <p className="mt-2 text-xs text-muted">Location notice acknowledged.</p>
          )}
        </div>
      ) : null}
      <p className="mt-2 text-sm">
        Status:{" "}
        {state?.onMeal ? "On meal" : state?.onBreak ? "On break" : state?.clockedIn ? "Clocked in" : "Clocked out"}
      </p>
      {locationNote ? <p className="mt-2 text-sm text-muted">{locationNote}</p> : null}
      {error ? <p className="mt-2 text-sm text-alert">{error}</p> : null}
      <div className={`mt-3 flex flex-wrap gap-2 ${large ? "grid grid-cols-2" : ""}`}>
        <Button className={`${large ? "min-h-14 text-base" : ""} !bg-[#16a34a] !text-white hover:!bg-[#15803d]`} disabled={busy || Boolean(state?.clockedIn)} onClick={() => void punch("clock_in")}>
          Clock In
        </Button>
        <Button variant="secondary" disabled={busy || !state?.clockedIn || state.onMeal} onClick={() => void punch("meal_start")}>
          Start meal
        </Button>
        <Button variant="secondary" disabled={busy || !state?.onMeal} onClick={() => void punch("meal_end")}>
          End meal
        </Button>
        <Button variant="secondary" disabled={busy || !state?.clockedIn || state.onBreak} onClick={() => void punch("break_start")}>
          Start break
        </Button>
        <Button variant="secondary" disabled={busy || !state?.onBreak} onClick={() => void punch("break_end")}>
          End break
        </Button>
        <Button className={`${large ? "min-h-14 text-base" : ""} !bg-[#7f1d1d] !text-white hover:!bg-[#641616]`} disabled={busy || !state?.clockedIn} onClick={() => void punch("clock_out")}>
          Clock Out
        </Button>
      </div>
    </section>
  );
}
