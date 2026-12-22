"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

export function I9OfficialUpload({
  uploaded,
  filename,
  uploadUrl,
  downloadUrl,
  onUploaded,
}: {
  uploaded: boolean;
  filename?: string;
  uploadUrl: string;
  downloadUrl?: string;
  onUploaded?: () => void;
}) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    setSaving(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch(uploadUrl, { method: "POST", body });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not upload the official Form I-9.");
      onUploaded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload the official Form I-9.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-2 rounded-2xl bg-paper p-3">
      <h3 className="font-medium">Official signed Form I-9 upload</h3>
      <p className="text-sm text-muted">
        Upload the signed official USCIS Form I-9 as a PDF, PNG, or JPG, up to 10 MB. Only company owners, managers, and
        this employee can view the file.
      </p>
      <p className="text-sm">
        Status: {uploaded ? `Uploaded${filename ? ` · ${filename}` : ""}` : "Not uploaded yet"}
      </p>
      <input
        type="file"
        accept="application/pdf,image/png,image/jpeg"
        disabled={saving}
        onChange={(event) => void upload(event.target.files?.[0])}
      />
      {uploaded && downloadUrl ? (
        <a href={downloadUrl} className="text-sm text-pine underline">
          View or download official Form I-9
        </a>
      ) : null}
      {error ? <p className="text-sm text-alert">{error}</p> : null}
      {saving ? <Button disabled>Uploading…</Button> : null}
    </div>
  );
}
