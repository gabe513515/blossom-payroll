import { headers } from "next/headers";

async function readRequestNonce(): Promise<string | undefined> {
  try {
    const headerStore = await headers();
    const nonce = headerStore.get("x-nonce")?.trim();
    return nonce || undefined;
  } catch {
    return undefined;
  }
}

export async function JsonLd({ data, nonce }: { data: unknown; nonce?: string }) {
  const resolvedNonce = nonce ?? (await readRequestNonce());
  const payload = Array.isArray(data) ? data : [data];
  return (
    <>
      {payload.map((node, index) => (
        <script
          key={index}
          type="application/ld+json"
          nonce={resolvedNonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(node) }}
        />
      ))}
    </>
  );
}
