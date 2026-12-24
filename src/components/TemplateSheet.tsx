"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/AccessProvider";
import { MaintenanceTracker } from "@/components/MaintenanceTracker";
import { Button } from "@/components/ui";
import { downloadCsv } from "@/lib/download-csv";
import {
  BIN_CHART_HOURS,
  DEFAULT_CLOSING_TASKS,
  DEFAULT_OPENING_TASKS,
  TEMP_LOG_SHIFTS,
  TEMP_LOG_STATIONS,
  hourLabel,
  opsTemplateBySlug,
  shiftChecklistCsv,
  templateCsv,
  templateCsvFilename,
  type OpsTemplateSlug,
} from "@/lib/ops-templates";

const cellClass = "min-h-10 w-full border-0 bg-transparent px-1 text-sm outline-none";

function blankRows(count: number, cols: number): string[][] {
  return Array.from({ length: count }, () => Array.from({ length: cols }, () => ""));
}

export function TemplateSheet({
  slug,
  preview = false,
  companyName: companyNameOverride,
}: {
  slug: OpsTemplateSlug;
  /** Public preview: show the sheet itself, with sign-up buttons instead of company-only tools. */
  preview?: boolean;
  companyName?: string;
}) {
  const access = useAccess();
  const companyName = companyNameOverride || (preview ? "Your company" : access.companyName || "Your company");
  const template = opsTemplateBySlug(slug);
  const [opening, setOpening] = useState(DEFAULT_OPENING_TASKS);
  const [closing, setClosing] = useState(DEFAULT_CLOSING_TASKS);
  const [newOpening, setNewOpening] = useState("");
  const [newClosing, setNewClosing] = useState("");

  useEffect(() => {
    if (slug !== "shift-checklist") return;
    try {
      const raw = window.localStorage.getItem(`blossom-checklist-${access.companyId ?? "preview"}`);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { opening?: string[]; closing?: string[] };
      if (parsed.opening?.length) setOpening(parsed.opening);
      if (parsed.closing?.length) setClosing(parsed.closing);
    } catch {
      /* ignore */
    }
  }, [access.companyId, slug]);

  function persistChecklist(nextOpening: string[], nextClosing: string[]) {
    setOpening(nextOpening);
    setClosing(nextClosing);
    try {
      window.localStorage.setItem(
        `blossom-checklist-${access.companyId ?? "preview"}`,
        JSON.stringify({ opening: nextOpening, closing: nextClosing }),
      );
    } catch {
      /* ignore */
    }
  }

  const csv = useMemo(() => {
    if (slug === "shift-checklist") return shiftChecklistCsv(companyName, opening, closing);
    return templateCsv(slug, companyName);
  }, [closing, companyName, opening, slug]);

  if (!template) return null;

  return (
    <div className="ops-template-page">
      {preview ? (
        <div className="print-hidden mb-4 flex flex-wrap items-center gap-2">
          <Link href="/templates" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
            All templates
          </Link>
          <Button onClick={() => window.print()}>Print this preview</Button>
          <Link href="/signup" className="inline-flex min-h-11 items-center rounded-full bg-pine px-4 text-sm font-semibold text-white">
            Start a plan to get the full library
          </Link>
        </div>
      ) : (
      <div className="print-hidden mb-4 flex flex-wrap items-center gap-2">
        <Link href="/templates" className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm text-pine-deep">
          All templates
        </Link>
        <Button onClick={() => window.print()}>Print / Save as PDF</Button>
        <Button variant="secondary" onClick={() => downloadCsv(templateCsvFilename(slug), csv)}>
          Download CSV
        </Button>
      </div>
      )}

      <article className="ops-template-sheet rounded-3xl border border-line bg-white p-4 sm:p-6">
        <header className="ops-template-header mb-4 border-b border-line pb-3">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-copper">Blossom Payroll · Operations Templates Library</p>
          {preview ? (
            <h2 className="mt-1 font-display text-3xl text-pine-deep">{template.title}</h2>
          ) : (
            <h1 className="mt-1 font-display text-3xl text-pine-deep">{template.title}</h1>
          )}
          <p className="mt-2 text-sm text-ink">
            Company: <strong>{companyName}</strong>
          </p>
          <p className="text-sm text-muted">{template.summary}</p>
        </header>

        {slug === "bin-chart" ? <BinChartSheet /> : null}
        {slug === "maintenance" ? <MaintenanceBlankSheet /> : null}
        {slug === "shift-checklist" ? (
          <>
          <p className="mb-4 text-sm text-muted">Saved on this device.</p>
          <ShiftChecklistSheet
            opening={opening}
            closing={closing}
            newOpening={newOpening}
            newClosing={newClosing}
            onNewOpening={setNewOpening}
            onNewClosing={setNewClosing}
            onChangeOpening={(next) => persistChecklist(next, closing)}
            onChangeClosing={(next) => persistChecklist(opening, next)}
          />
          </>
        ) : null}
        {slug === "temp-log" ? <TempLogSheet /> : null}
        {slug === "waste-variance" ? <WasteSheet /> : null}
        {slug === "inventory" ? <InventorySheet /> : null}
      </article>

      {slug === "maintenance" && !preview ? <MaintenanceTracker companyName={companyName} /> : null}
    </div>
  );
}

function BinChartSheet() {
  return (
    <div className="overflow-x-auto">
      <p className="mb-3 text-sm text-muted">Post this sheet on the prep wall. Fill build-to counts by hand until POS history is available.</p>
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase text-muted">
            <th className="px-2 py-2">Hour</th>
            <th className="px-2 py-2">Item</th>
            <th className="px-2 py-2">Build-to</th>
            <th className="px-2 py-2">Actual prepped</th>
            <th className="px-2 py-2">Sold</th>
            <th className="px-2 py-2">Waste</th>
          </tr>
        </thead>
        <tbody>
          {BIN_CHART_HOURS.flatMap((hour) =>
            [0, 1].map((slot) => (
              <tr key={`${hour}-${slot}`} className="border-b border-line">
                <td className="px-2 py-1 font-medium">{slot === 0 ? hourLabel(hour) : ""}</td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${hourLabel(hour)} item ${slot + 1}`} />
                </td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${hourLabel(hour)} build-to ${slot + 1}`} />
                </td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${hourLabel(hour)} prepped ${slot + 1}`} />
                </td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${hourLabel(hour)} sold ${slot + 1}`} />
                </td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${hourLabel(hour)} waste ${slot + 1}`} />
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}

function MaintenanceBlankSheet() {
  const rows = blankRows(10, 7);
  return (
    <div className="overflow-x-auto">
      <h2 className="mb-2 font-medium">Blank Preventive Maintenance Schedule Chart</h2>
      <p className="mb-3 text-sm text-muted">
        Frequency: Daily / Weekly / Monthly / Quarterly / Annual. Typical assets include fryers, walk-in cooler, HVAC,
        ovens, POS terminals, and vehicles.
      </p>
      <table className="w-full min-w-[860px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase text-muted">
            <th className="px-2 py-2">Equipment/Asset</th>
            <th className="px-2 py-2">Serial/Location</th>
            <th className="px-2 py-2">Frequency</th>
            <th className="px-2 py-2">Last Serviced</th>
            <th className="px-2 py-2">Next Due</th>
            <th className="px-2 py-2">Technician/Notes</th>
            <th className="px-2 py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-line">
              {row.map((_, colIndex) => (
                <td key={colIndex} className="px-2 py-1">
                  <input className={cellClass} aria-label={`Maintenance row ${rowIndex + 1} column ${colIndex + 1}`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ShiftChecklistSheet({
  opening,
  closing,
  newOpening,
  newClosing,
  onNewOpening,
  onNewClosing,
  onChangeOpening,
  onChangeClosing,
}: {
  opening: string[];
  closing: string[];
  newOpening: string;
  newClosing: string;
  onNewOpening: (value: string) => void;
  onNewClosing: (value: string) => void;
  onChangeOpening: (value: string[]) => void;
  onChangeClosing: (value: string[]) => void;
}) {
  return (
    <div className="grid gap-5">
      <ChecklistBlock
        title="Opening shift"
        items={opening}
        draft={newOpening}
        onDraft={onNewOpening}
        onChange={onChangeOpening}
      />
      <ChecklistBlock
        title="Closing shift"
        items={closing}
        draft={newClosing}
        onDraft={onNewClosing}
        onChange={onChangeClosing}
      />
      <div className="grid gap-3 rounded-2xl bg-paper p-4 sm:grid-cols-2">
        <p className="text-sm">Opening manager verification: ______________________ Date: __________</p>
        <p className="text-sm">Closing manager verification: ______________________ Date: __________</p>
      </div>
    </div>
  );
}

function ChecklistBlock({
  title,
  items,
  draft,
  onDraft,
  onChange,
}: {
  title: string;
  items: string[];
  draft: string;
  onDraft: (value: string) => void;
  onChange: (value: string[]) => void;
}) {
  return (
    <section>
      <h2 className="font-medium">{title}</h2>
      <table className="mt-2 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase text-muted">
            <th className="px-2 py-2">Task</th>
            <th className="px-2 py-2">Done</th>
            <th className="px-2 py-2">Initials</th>
            <th className="px-2 py-2">Time</th>
            <th className="print-hidden px-2 py-2"> </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item}-${index}`} className="border-b border-line">
              <td className="px-2 py-1">
                <input
                  className={cellClass}
                  value={item}
                  onChange={(event) => onChange(items.map((current, currentIndex) => (currentIndex === index ? event.target.value : current)))}
                />
              </td>
              <td className="px-2 py-1">☐</td>
              <td className="px-2 py-1">
                <input className={cellClass} aria-label={`${title} initials ${index + 1}`} />
              </td>
              <td className="px-2 py-1">
                <input className={cellClass} aria-label={`${title} time ${index + 1}`} />
              </td>
              <td className="print-hidden px-2 py-1">
                <button type="button" className="text-sm text-pine" onClick={() => onChange(items.filter((_, currentIndex) => currentIndex !== index))}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="print-hidden mt-3 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const next = draft.trim();
          if (!next) return;
          onChange([...items, next]);
          onDraft("");
        }}
      >
        <input
          className="min-h-11 flex-1 rounded-2xl border border-line px-3 text-sm"
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          placeholder={`Add a ${title.toLowerCase()} task`}
        />
        <Button type="submit" variant="secondary">
          Add task
        </Button>
      </form>
    </section>
  );
}

function TempLogSheet() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase text-muted">
            <th className="px-2 py-2">Shift</th>
            <th className="px-2 py-2">Time</th>
            <th className="px-2 py-2">Station</th>
            <th className="px-2 py-2">Target</th>
            <th className="px-2 py-2">Reading</th>
            <th className="px-2 py-2">Corrective action</th>
            <th className="px-2 py-2">Initials</th>
          </tr>
        </thead>
        <tbody>
          {TEMP_LOG_SHIFTS.flatMap((shift) =>
            TEMP_LOG_STATIONS.map((station) => (
              <tr key={`${shift}-${station.key}`} className="border-b border-line">
                <td className="px-2 py-2">{shift}</td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${shift} ${station.label} time`} />
                </td>
                <td className="px-2 py-2">{station.label}</td>
                <td className="px-2 py-2 text-muted">{station.target}</td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${shift} ${station.label} reading`} />
                </td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${shift} ${station.label} corrective action`} />
                </td>
                <td className="px-2 py-1">
                  <input className={cellClass} aria-label={`${shift} ${station.label} initials`} />
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}

function WasteSheet() {
  const rows = blankRows(12, 7);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase text-muted">
            <th className="px-2 py-2">Item</th>
            <th className="px-2 py-2">Unit cost</th>
            <th className="px-2 py-2">Prepped</th>
            <th className="px-2 py-2">Wasted</th>
            <th className="px-2 py-2">Waste $</th>
            <th className="px-2 py-2">Reason</th>
            <th className="px-2 py-2">Manager sign-off</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-line">
              {row.map((_, colIndex) => (
                <td key={colIndex} className="px-2 py-1">
                  <input className={cellClass} aria-label={`Waste row ${rowIndex + 1} column ${colIndex + 1}`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-sm">Manager sign-off: ______________________________ Date: __________</p>
    </div>
  );
}

function InventorySheet() {
  const rows = blankRows(15, 7);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase text-muted">
            <th className="px-2 py-2">SKU</th>
            <th className="px-2 py-2">Item</th>
            <th className="px-2 py-2">Par level</th>
            <th className="px-2 py-2">On-hand count</th>
            <th className="px-2 py-2">Order qty</th>
            <th className="px-2 py-2">Vendor</th>
            <th className="px-2 py-2">Unit cost</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-line">
              {row.map((_, colIndex) => (
                <td key={colIndex} className="px-2 py-1">
                  <input className={cellClass} aria-label={`Inventory row ${rowIndex + 1} column ${colIndex + 1}`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
