export const POS_OFFLINE_QUEUE_KEY = "blossom_pos_offline_queue_v1";

export type QueuedPosSale = {
  id: string;
  queuedAt: string;
  totalCents: number;
  payload: {
    lines: Array<{ itemId: number; qty: number }>;
    discountPercent: number;
    discountCents: number;
    tipCents: number;
    customerEmail: string;
    orderType?: string;
  };
};

export function readPosOfflineQueue(storage?: Pick<Storage, "getItem"> | null): QueuedPosSale[] {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(POS_OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedPosSale =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.queuedAt === "string" &&
        typeof item.totalCents === "number" &&
        Boolean(item.payload) &&
        Array.isArray(item.payload.lines),
    );
  } catch {
    return [];
  }
}

export function writePosOfflineQueue(
  queue: QueuedPosSale[],
  storage?: Pick<Storage, "setItem" | "removeItem"> | null,
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return;
  try {
    if (queue.length === 0) {
      store.removeItem(POS_OFFLINE_QUEUE_KEY);
    } else {
      store.setItem(POS_OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    }
  } catch {
    // Ignore storage quota errors in private browsing modes
  }
}

export function enqueuePosOfflineSale(
  sale: Omit<QueuedPosSale, "id" | "queuedAt">,
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
): QueuedPosSale[] {
  const current = readPosOfflineQueue(storage);
  const next: QueuedPosSale[] = [
    ...current,
    {
      ...sale,
      id: `offline-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      queuedAt: new Date().toISOString(),
    },
  ];
  writePosOfflineQueue(next, storage);
  return next;
}
