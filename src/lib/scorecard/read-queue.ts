/**
 * Runs `worker` for each id with at most `concurrency` running at once, in the given order.
 * A failing worker does not stop the others; already finished work is kept.
 */
export async function runQueue<T>(ids: readonly T[], concurrency: number, worker: (id: T) => Promise<void>): Promise<void> {
  const limit = Math.max(1, Math.floor(concurrency) || 1);
  let next = 0;
  const lane = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      try {
        await worker(id);
      } catch {
        /* reported by the worker on its own item */
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, ids.length) }, lane));
}
