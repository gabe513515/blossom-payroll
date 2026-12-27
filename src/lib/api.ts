export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    if (response.status === 403 && (data as { code?: string }).code === "step_up_required") {
      const password = typeof window !== "undefined" ? window.prompt("Confirm your password to continue.") : "";
      if (password) {
        await fetch("/api/auth/step-up", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password }),
        });
        return api<T>(url, init);
      }
    }
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

export function money(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function hoursLabel(value: number): string {
  return `${value.toFixed(1)}h`;
}
