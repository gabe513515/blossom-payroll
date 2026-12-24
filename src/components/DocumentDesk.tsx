"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, Field, inputClass, Modal } from "@/components/ui";

type DocumentRow = {
  id: number;
  category: string;
  title: string;
  description?: string;
  requiresAck: boolean;
  currentVersion: number;
};

export function DocumentDesk({ category, canUpload }: { category: "benefits" | "handbook" | "policy"; canUpload: boolean }) {
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<{ id: number; title: string; description: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const result = await api<{ documents: DocumentRow[] }>("/api/documents");
    setDocuments(result.documents.filter((item) => item.category === category || (category === "policy" && item.category === "handbook")));
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load documents."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  async function saveEdit() {
    if (!editing) return;
    setSaving(true);
    try {
      await api(`/api/documents/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: editing.title, description: editing.description }),
      });
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the document.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(document: DocumentRow) {
    if (!window.confirm(`Delete "${document.title}"? Employees will no longer be able to view or download it.`)) return;
    try {
      await api(`/api/documents/${document.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the document.");
    }
  }

  return (
    <section className="mb-5 rounded-3xl border border-line bg-card p-4">
      <h2 className="font-medium">Uploaded files</h2>
      <p className="mt-1 text-sm text-muted">PDF, DOCX, PNG, and JPG files (8 MB or smaller) stay with this company. Downloads go through an authorized route.</p>
      {error ? <p className="mt-2 text-sm text-alert">{error}</p> : null}
      {notice ? <p className="mt-2 text-sm text-pine-deep">{notice}</p> : null}
      {canUpload ? (
        <form
          className="mt-3 grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!file) return;
            if (file.size > 8 * 1024 * 1024) {
              setError("Files must be 8 MB or smaller.");
              return;
            }
            const body = new FormData();
            body.set("file", file);
            body.set("title", title || file.name);
            body.set("description", description);
            body.set("category", category);
            body.set("requiresAck", "true");
            setError("");
            setNotice("");
            void fetch("/api/documents", { method: "POST", body })
              .then(async (response) => {
                const data = (await response.json().catch(() => ({}))) as { error?: string };
                if (!response.ok) throw new Error(data.error || "Could not upload the file.");
                setTitle("");
                setDescription("");
                setFile(null);
                setFileKey((key) => key + 1);
                setNotice("File uploaded.");
                await load();
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not upload the file."));
          }}
        >
          <Field label="Title">
            <input className={inputClass} value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Field label="Description (optional)">
            <input className={inputClass} value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} />
          </Field>
          <input key={fileKey} type="file" aria-label="Choose a file to upload" className="block w-full min-w-0 max-w-full text-sm file:mr-3 file:rounded-full file:border file:border-line file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-pine-deep" accept=".pdf,.docx,.png,.jpg,.jpeg" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <Button type="submit" disabled={!file}>Upload file</Button>
        </form>
      ) : null}
      <ul className="mt-3 grid gap-2">
        {documents.map((document) => (
          <li key={document.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block font-medium">{document.title}</span>
              {document.description ? <span className="block text-xs text-muted">{document.description}</span> : null}
            </span>
            <span className="flex flex-wrap gap-3">
              <a className="text-pine underline" href={`/api/documents/${document.id}?inline=1`} target="_blank" rel="noopener noreferrer">View</a>
              <a className="text-pine underline" href={`/api/documents/${document.id}`}>Download</a>
              <button
                type="button"
                className="text-pine underline"
                onClick={() => {
                  setError("");
                  void api(`/api/documents/${document.id}`, { method: "POST" })
                    .then(() => setNotice(`Acknowledged "${document.title}".`))
                    .catch((err: unknown) =>
                      setError(err instanceof Error ? err.message : "Could not record acknowledgment."),
                    );
                }}
              >
                Acknowledge
              </button>
              {canUpload ? (
                <>
                  <button
                    type="button"
                    className="text-pine underline"
                    onClick={() => setEditing({ id: document.id, title: document.title, description: document.description ?? "" })}
                  >
                    Edit
                  </button>
                  <button type="button" className="text-alert underline" onClick={() => void remove(document)}>
                    Delete
                  </button>
                </>
              ) : null}
            </span>
          </li>
        ))}
      </ul>

      {editing ? (
        <Modal title="Edit uploaded file" onClose={() => setEditing(null)}>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void saveEdit();
            }}
          >
            <Field label="Title">
              <input className={inputClass} value={editing.title} maxLength={120} required onChange={(event) => setEditing({ ...editing, title: event.target.value })} />
            </Field>
            <Field label="Description (optional)">
              <textarea className={`${inputClass} min-h-24 py-2`} value={editing.description} maxLength={1000} onChange={(event) => setEditing({ ...editing, description: event.target.value })} />
            </Field>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}
