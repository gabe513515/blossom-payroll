"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAccess } from "@/components/AccessProvider";

export type PunchState = {
  lastPunch: string | null;
  lastPunchAt: string | null;
  clockedIn: boolean;
  onMeal: boolean;
  onBreak: boolean;
};

type TimekeepingConfig = {
  geofenceRequired: boolean;
  timezone?: string;
};

export function useClockPunch(onPunch?: () => void) {
  const [state, setState] = useState<PunchState | null>(null);
  const [mealCopy, setMealCopy] = useState("");
  const [timezone, setTimezone] = useState("America/Chicago");
  const [geofenceRequired, setGeofenceRequired] = useState(false);
  const [gpsNoticeAcknowledged, setGpsNoticeAcknowledged] = useState(true);
  const [error, setError] = useState("");
  const [locationNote, setLocationNote] = useState("");
  const [busy, setBusy] = useState(false);
  const access = useAccess();
  const linkedToEmployee = access.employeeId != null;

  const load = useCallback(async () => {
    try {
      const result = await api<{
        state: PunchState;
        mealCopy: string;
        config?: TimekeepingConfig;
        gpsNoticeAcknowledged?: boolean;
      }>("/api/punches");
      setState(result.state);
      setMealCopy(result.mealCopy);
      setTimezone(result.config?.timezone || "America/Chicago");
      setGeofenceRequired(Boolean(result.config?.geofenceRequired));
      setGpsNoticeAcknowledged(Boolean(result.gpsNoticeAcknowledged));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load clock status.");
    }
  }, []);

  useEffect(() => {
    if (!linkedToEmployee) {
      setError("This sign-in is not linked to an employee record.");
      return;
    }
    void load();
  }, [linkedToEmployee, load]);

  async function acknowledgeGpsNotice() {
    await api("/api/punches/gps-notice", { method: "POST", body: JSON.stringify({}) });
    setGpsNoticeAcknowledged(true);
  }

  async function punch(punchType: string, review?: { timesheetDecision: "approved" | "denied"; denialReason?: string }) {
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
        body: JSON.stringify({ punchType, ...(coords ?? {}), ...(review ?? {}) }),
      });
      await load();
      onPunch?.();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record that punch.");
      return false;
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

  const onClock = Boolean(state?.clockedIn || state?.onMeal || state?.onBreak);

  return {
    access,
    linkedToEmployee,
    state,
    mealCopy,
    timezone,
    geofenceRequired,
    gpsNoticeAcknowledged,
    error,
    setError,
    locationNote,
    busy,
    onClock,
    load,
    punch,
    acknowledgeGpsNotice,
  };
}
