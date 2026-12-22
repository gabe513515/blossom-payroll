"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/download-csv";
import {
  MAINTENANCE_FREQUENCIES,
  blankMaintenanceCsv,
  maintenanceScheduleCsv,
  maintenanceStatusLabel,
  type MaintenanceAsset,
  type MaintenanceDueStatus,
  type MaintenanceFrequency,
} from "@/lib/ops-maintenance";
import { Badge, Button, ErrorBanner, Field, inputClass } from "@/components/ui";

type TrackerResponse = {
  companyName: string;
  today: string;
  assets: MaintenanceAsset[];
};

const emptyDraft = {
  equipmentName: "",
  serialLocation: "",
  frequency: "monthly" as MaintenanceFrequency,
  lastServiced: "",
  nextDue: "",
  technicianNotes: "",
};

function statusTone(status: MaintenanceDueStatus): "good" | "warn" | "bad" | "neutral" {
  if (status === "overdue") return "bad";
  if (status === "due_soon") return "warn";
  if (status === "ok") return "good";
  return "neutral";
}

export function MaintenanceTracker({ companyName }: { companyName: string }) {
  const [assets, setAssets] = useState<MaintenanceAsset[]>([]);
  const [today, setToday] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(emptyDraft);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState("");

  async function load() {
    const result = await api<TrackerResponse>("/api/templates/maintenance");
    setAssets(result.assets);
    setToday(result.today);
    setError("");
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load maintenance items."));
  }, []);

  async function save() {
    setBusy("save");
    try {
      if (editingId) {
        await api(`/api/templates/maintenance/${editingId}`, { method: "PATCH", body: JSON.stringify(draft) });
      } else {
        await api("/api/templates/maintenance", { method: "POST", body: JSON.stringify(draft) });
      }
      setDraft(emptyDraft);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that equipment.");
    } finally {
      setBusy("");
    }
  }

  async function markServiced(asset: MaintenanceAsset) {
    setBusy(`service-${asset.id}`);
    try {
      await api(`/api/templates/maintenance/${asset.id}`, {
        method: "PATCH",
        body: JSON.stringify({ markServiced: true, lastServiced: today, technicianNotes: asset.technicianNotes }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark that item serviced.");
    } finally {
      setBusy("");
    }
  }

  async function remove(id: number) {
    setBusy(`delete-${id}`);
    try {
      await api(`/api/templates/maintenance/${id}`, { method: "DELETE" });
      if (editingId === id) {
        setEditingId(null);
        setDraft(emptyDraft);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove that item.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="mt-6 grid gap-4">
      <div className="print-hidden rounded-3xl border border-line bg-white p-4">
        <h2 className="font-display text-2xl text-pine-deep">Live Preventive Maintenance Tracker</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Add the real equipment this company services. Marking an item serviced sets last serviced to today and updates
          the next due date from the frequency.
        </p>
        <ErrorBanner message={error} />
        <form
          className="mt-4 grid gap-3 md:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field label="Equipment/Asset">
            <input
              className={inputClass}
              value={draft.equipmentName}
              onChange={(event) => setDraft({ ...draft, equipmentName: event.target.value })}
              placeholder="Fryer, walk-in cooler, HVAC, oven, POS terminal, vehicle"
            />
          </Field>
          <Field label="Serial/Location">
            <input
              className={inputClass}
              value={draft.serialLocation}
              onChange={(event) => setDraft({ ...draft, serialLocation: event.target.value })}
            />
          </Field>
          <Field label="Frequency">
            <select
              className={inputClass}
              value={draft.frequency}
              onChange={(event) => setDraft({ ...draft, frequency: event.target.value as MaintenanceFrequency })}
            >
              {MAINTENANCE_FREQUENCIES.map((frequency) => (
                <option key={frequency} value={frequency}>
                  {frequency[0].toUpperCase() + frequency.slice(1)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Last Serviced">
            <input
              className={inputClass}
              type="date"
              value={draft.lastServiced}
              onChange={(event) => setDraft({ ...draft, lastServiced: event.target.value })}
            />
          </Field>
          <Field label="Next Due">
            <input
              className={inputClass}
              type="date"
              value={draft.nextDue}
              onChange={(event) => setDraft({ ...draft, nextDue: event.target.value })}
            />
          </Field>
          <Field label="Technician/Notes">
            <input
              className={inputClass}
              value={draft.technicianNotes}
              onChange={(event) => setDraft({ ...draft, technicianNotes: event.target.value })}
            />
          </Field>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <Button type="submit" disabled={busy !== ""}>
              {editingId ? "Save equipment" : "Add equipment"}
            </Button>
            {editingId ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setEditingId(null);
                  setDraft(emptyDraft);
                }}
              >
                Cancel edit
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => downloadCsv("blossom-maintenance-schedule.csv", maintenanceScheduleCsv(companyName, assets))}
            >
              Download live CSV
            </Button>
            <Button variant="secondary" onClick={() => downloadCsv("blossom-maintenance-blank.csv", blankMaintenanceCsv(companyName))}>
              Download blank CSV
            </Button>
          </div>
        </form>
      </div>

      <div className="overflow-x-auto rounded-3xl border border-line bg-white p-4">
        <h3 className="font-medium">Live schedule</h3>
        {assets.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No equipment yet. Add fryers, coolers, HVAC, ovens, POS terminals, or vehicles.</p>
        ) : (
          <table className="mt-3 min-w-[720px] w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase text-muted">
                <th className="px-2 py-2">Equipment/Asset</th>
                <th className="px-2 py-2">Serial/Location</th>
                <th className="px-2 py-2">Frequency</th>
                <th className="px-2 py-2">Last Serviced</th>
                <th className="px-2 py-2">Next Due</th>
                <th className="px-2 py-2">Technician/Notes</th>
                <th className="px-2 py-2">Status</th>
                <th className="print-hidden px-2 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {assets.map((asset) => (
                <tr key={asset.id} className="border-b border-line align-top">
                  <td className="px-2 py-2 font-medium">{asset.equipmentName}</td>
                  <td className="px-2 py-2">{asset.serialLocation || "—"}</td>
                  <td className="px-2 py-2 capitalize">{asset.frequency}</td>
                  <td className="px-2 py-2">{asset.lastServiced || "—"}</td>
                  <td className="px-2 py-2">{asset.nextDue || "—"}</td>
                  <td className="px-2 py-2">{asset.technicianNotes || "—"}</td>
                  <td className="px-2 py-2">
                    <Badge tone={statusTone(asset.status)}>{maintenanceStatusLabel(asset.status)}</Badge>
                  </td>
                  <td className="print-hidden px-2 py-2">
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" disabled={busy !== ""} onClick={() => void markServiced(asset)}>
                        Mark serviced
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setEditingId(asset.id);
                          setDraft({
                            equipmentName: asset.equipmentName,
                            serialLocation: asset.serialLocation,
                            frequency: asset.frequency,
                            lastServiced: asset.lastServiced,
                            nextDue: asset.nextDue,
                            technicianNotes: asset.technicianNotes,
                          });
                        }}
                      >
                        Edit
                      </Button>
                      <Button variant="ghost" disabled={busy !== ""} onClick={() => void remove(asset.id)}>
                        Remove
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
