// Double-submit and idempotency lock for critical state-changing routes:
// Run Payroll, Void Payroll, Approve Timesheet, and Clock In/Out.
import { createHash } from "node:crypto";
import { HttpError } from "./validate";

type CachedEntry = {
  status: number;
  body: unknown;
  expiresAt: number;
};

const inFlight = new Map<string, Promise<{ status: number; body: unknown }>>();
const completed = new Map<string, CachedEntry>();

const DEFAULT_TTL_MS = 60_000;

function pruneExpired(now: number): void {
  for (const [key, entry] of completed.entries()) {
    if (entry.expiresAt <= now) completed.delete(key);
  }
}

export function extractIdempotencyKey(request: Request): string | null {
  const header =
    request.headers.get("idempotency-key") ??
    request.headers.get("x-idempotency-key");
  const trimmed = header?.trim() ?? "";
  if (!trimmed) return null;
  return trimmed.slice(0, 128);
}

export function fingerprintPayload(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload ?? {})).digest("hex").slice(0, 24);
}

export async function withIdempotency<T>(input: {
  scope: string;
  key: string;
  ttlMs?: number;
  run: () => Promise<{ status?: number; body: T }>;
}): Promise<{ status: number; body: T; replayed: boolean }> {
  const now = Date.now();
  pruneExpired(now);
  const fullKey = `${input.scope}:${input.key}`;

  const cached = completed.get(fullKey);
  if (cached && cached.expiresAt > now) {
    return { status: cached.status, body: cached.body as T, replayed: true };
  }

  if (inFlight.has(fullKey)) {
    throw new HttpError(409, "A duplicate request is already in progress. Please wait a moment and try again.");
  }

  const promise = (async () => {
    const result = await input.run();
    const status = result.status ?? 200;
    completed.set(fullKey, {
      status,
      body: result.body,
      expiresAt: Date.now() + (input.ttlMs ?? DEFAULT_TTL_MS),
    });
    return { status, body: result.body };
  })();

  inFlight.set(fullKey, promise);
  try {
    const resolved = await promise;
    return { status: resolved.status, body: resolved.body as T, replayed: false };
  } finally {
    inFlight.delete(fullKey);
  }
}

export function clearIdempotencyStore(): void {
  inFlight.clear();
  completed.clear();
}
