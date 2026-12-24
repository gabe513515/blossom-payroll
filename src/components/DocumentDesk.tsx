"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, Field, inputClass } from "@/components/ui";

type DocumentRow = {
  id: number;
  category: string;
  title: string;
  requiresAck: boolean;
  currentVersion: number;
};

export function DocumentDesk({ category, canUpload }: { category: "benefits" | "handbook" | "policy"; canUpload: boolean }) {
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  async function load() {
    const result = await api<{ documents: DocumentRow[] }>("/api/documents");
    setDocuments(result.documents.filter((item) => item.category === category || (category === "policy" && item.category === "handbook")));
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load documents."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  return (
    <section className="mb-5 rounded-3xl border border-line bg-card p-4">
      <h2 className="font-medium">Uploaded files</h2>
      <p className="mt-1 text-sm text-muted">PDF, DOCX, PNG, and JPG files stay with this company. Downloads go through an authorized route.</p>
      {error ? <p className="mt-2 text-sm text-alert">{error}</p> : null}
      {canUpload ? (
        <form
          className="mt-3 grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!file) return;
            const body = new FormData();
            body.set("file", file);
            body.set("title", title || file.name);
            body.set("category", category);
            body.set("requiresAck", "true");
            void fetch("/api/documents", { method: "POST", body })
              .then(async (response) => {
                const data = (await response.json().catch(() => ({}))) as { error?: string };
                if (!response.ok) throw new Error(data.error || "Could not upload the file.");
                setTitle("");
                setFile(null);
                await load();
              })
              .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not upload the file."));
          }}
        >
          <Field label="Title">
            <input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <input type="file" aria-label="Choose a file to upload" className="block w-full min-w-0 max-w-full text-sm file:mr-3 file:rounded-full file:border file:border-line file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-pine-deep" accept=".pdf,.docx,.png,.jpg,.jpeg" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <Button type="submit" disabled={!file}>Upload file</Button>
        </form>
      ) : null}
      <ul className="mt-3 grid gap-2">
        {documents.map((document) => (
          <li key={document.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-paper px-3 py-2 text-sm">
            <span>{document.title}</span>
            <span className="flex gap-2">
              <a className="text-pine underline" href={`/api/documents/${document.id}`}>Download</a>
              <button
                type="button"
                className="text-pine underline"
                onClick={() => {
                  void api(`/api/documents/${document.id}`, { method: "POST" }).catch((err: unknown) =>
                    setError(err instanceof Error ? err.message : "Could not record acknowledgment."),
                  );
                }}
              >
                Acknowledge
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
