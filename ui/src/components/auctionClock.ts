import type { ReverseAuction } from '../types/chat';

// A clock per mounted auction view, shared by its visible labels and selected RFQ.
// Only the server can close a real auction. Sync even when listRevision is unchanged.
export function createAuctionClock() {
  const listeners = new Set<() => void>();
  const targets = new Map<Element, (visible: boolean) => void>();
  let observer: IntersectionObserver | undefined;
  let timer: number | undefined;
  let offset: number | undefined;
  let now = Date.now();
  let local = new Map<string, { start: number; seconds: number }>();

  function tick() {
    now = Date.now();
    for (const listener of listeners) listener();
  }

  function schedule() {
    window.clearInterval(timer);
    timer = undefined;
    if (!document.hidden && listeners.size) {
      tick();
      timer = window.setInterval(tick, 1000);
    }
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    if (listeners.size === 1) {
      document.addEventListener('visibilitychange', schedule);
      schedule();
    }
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        document.removeEventListener('visibilitychange', schedule);
        window.clearInterval(timer);
        timer = undefined;
      }
    };
  }

  function observe(target: Element, listener: () => void) {
    if (typeof IntersectionObserver === 'undefined') return subscribe(listener);
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) targets.get(entry.target)?.(entry.isIntersecting);
    });
    let stop: (() => void) | undefined;
    targets.set(target, (visible: boolean) => {
      if (visible && !stop) {
        stop = subscribe(listener);
        // The first subscription already synchronized the shared clock.
        if (listeners.size > 1 && !document.hidden) listener();
      } else if (!visible) {
        stop?.();
        stop = undefined;
      }
    });
    observer.observe(target);
    return () => {
      observer?.unobserve(target);
      targets.delete(target);
      stop?.();
      if (!targets.size) {
        observer?.disconnect();
        observer = undefined;
      }
    };
  }

  function sync(serverTime: number) {
    offset = serverTime - Date.now();
    tick();
  }

  // Standalone examples use a remaining duration instead of server time.
  function syncLocal(rows: ReverseAuction[]) {
    const next = new Map<string, {start: number; seconds: number}>();
    const start = Date.now();
    for (const row of rows) {
      if (row.status !== 'Live') continue;
      const old = local.get(row.id);
      next.set(row.id, old?.seconds === row.secondsLeft ? old : { start, seconds: row.secondsLeft });
    }
    local = next;
    tick();
  }

  function remaining(row: ReverseAuction, at = now) {
    if (row.status !== 'Live') return row.secondsLeft;
    if (offset !== undefined && row.createOptions) {
      return Math.max(0, Math.ceil((row.createOptions.deadline - (at + offset)) / 1000));
    }
    const base = local.get(row.id);
    if (!base || base.seconds !== row.secondsLeft) return row.secondsLeft;
    return Math.max(0, base.seconds - Math.max(0, Math.floor((at - base.start) / 1000)));
  }

  return { sync, syncLocal, subscribe, observe, remaining };
}

export type AuctionClock = ReturnType<typeof createAuctionClock>;
