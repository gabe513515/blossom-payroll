const cache = globalThis as typeof globalThis & {
  __blossomReminderDispatchQueues?: Partial<Record<"tax" | "workforce", Promise<void>>>;
};

/** Serialize automatic and HTTP dispatches of the same reminder job in this process. */
export async function withReminderDispatchLock<T>(job: "tax" | "workforce", run: () => Promise<T>): Promise<T> {
  const queues = (cache.__blossomReminderDispatchQueues ??= {});
  const previous = queues[job] ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  queues[job] = tail;
  await previous;
  try {
    return await run();
  } finally {
    release();
    if (queues[job] === tail) delete queues[job];
  }
}
