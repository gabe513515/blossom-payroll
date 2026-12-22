"use client";

import { useState } from "react";

export function UseCurrentLocationButton({
  onLocated,
  onError,
}: {
  onLocated: (latitude: string, longitude: string) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-white px-4 text-sm font-medium text-pine-deep"
      disabled={busy}
      onClick={() => {
        if (!navigator.geolocation) {
          onError("This browser cannot share a location. You can type the coordinates, or skip them for now.");
          return;
        }
        setBusy(true);
        navigator.geolocation.getCurrentPosition(
          (position) => {
            onLocated(String(position.coords.latitude), String(position.coords.longitude));
            setBusy(false);
          },
          () => {
            onError("Location permission was denied. You can type the coordinates later, or skip them for now.");
            setBusy(false);
          },
        );
      }}
    >
      {busy ? "Finding your location…" : "Use my current location"}
    </button>
  );
}
