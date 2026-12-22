"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";

type InstallEvent = Event & { prompt: () => Promise<void> };

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js");
    }
    if (isStandalone() || localStorage.getItem("blossom-install-dismissed") === "1") return;
    setHidden(false);
    if (isIos()) setIosHint(true);

    function onPrompt(event: Event) {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
      setHidden(false);
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (hidden || (!installEvent && !iosHint)) return null;

  return (
    <div className="print-hidden fixed inset-x-3 bottom-24 z-40 rounded-3xl border border-line bg-card p-4 shadow-xl lg:bottom-4 lg:left-auto lg:right-4 lg:w-80">
      <p className="font-medium text-pine-deep">Install Blossom</p>
      <p className="mt-1 text-sm leading-6 text-muted">
        {iosHint
          ? "On iPhone or iPad, tap Share, then Add to Home Screen. The same app installs on Android from this page."
          : "Add Blossom Payroll Services to this Android phone. The same app installs on iPhone and iPad."}
      </p>
      <div className="mt-3 flex gap-2">
        {installEvent ? (
          <Button
            onClick={() => {
              void installEvent.prompt().then(() => setHidden(true));
            }}
          >
            Install
          </Button>
        ) : null}
        <Button
          variant="secondary"
          onClick={() => {
            localStorage.setItem("blossom-install-dismissed", "1");
            setHidden(true);
          }}
        >
          Not now
        </Button>
      </div>
    </div>
  );
}
