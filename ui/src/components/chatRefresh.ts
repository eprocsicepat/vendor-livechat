// Serialize snapshot reads. Events during a slow read need only one trailing read.
// Invalidate a pre-write response immediately when the server accepts a send.
export function snapshotQueue<T>(
  load: () => Promise<T>, apply: (snapshot: T) => void, failed: (error: Error) => void,
) {
  let busy = false, queued = false, stopped = false, revision = 0;
  async function request() {
    if (stopped) return;
    if (busy) { queued = true; return; }
    busy = true;
    try {
      do {
        queued = false;
        const start = revision;
        try {
          const value = await load();
          if (!stopped && revision === start) apply(value);
        } catch (error) {
          if (!stopped && revision === start) failed(error as Error);
        }
      } while (!stopped && queued);
    } finally {
      busy = false;
    }
  }
  return {
    request,
    invalidate() { revision++; if (busy) queued = true; },
    stop() { stopped = true; },
  };
}

// A WS event can refer to one conversation, a batch, or a general change.
// Reuse only rows with equal server fields and no matching explicit event.
export function mergeInbox<T extends {id:string; vendor_id:string}>(
  before: T[], next: T[], touched: ReadonlySet<string> | null,
): T[] {
  if (!touched || !before.length) return next;
  const previous = new Map(before.map(row => [row.vendor_id, row]));
  const rows = next.map(row => {
    const old = previous.get(row.vendor_id);
    if (!old || old.id !== row.id || touched.has(row.id)) return row;
    const keys = Object.keys(row) as (keyof T)[];
    return keys.length === Object.keys(old).length && keys.every(k => row[k] === old[k]) ? old : row;
  });
  return rows.length === before.length && rows.every((row, i) => row === before[i]) ? before : rows;
}

// A websocket snapshot can contain a sent message before its HTTP response arrives.
export function appendSent<T extends {id:string}>(messages:T[], message:T):T[] {
  return messages.some(m => m.id === message.id) ? messages : [...messages, message];
}
