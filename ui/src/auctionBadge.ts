import {useEffect} from 'react';

let count = 0;
export const getAuctionBadge = () => count;

function publish(value: number) {
  if (Number.isSafeInteger(value) && value >= 0 && count !== value) {
    count = value;
    window.dispatchEvent(new Event('portal-unread'));
  }
}

export function useAuctionBadge(account: string | undefined, page: string) {
  useEffect(() => { publish(0); }, [account]);
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    let pending = false;
    let queuedCursor = 0;
    async function refresh(cursor = 0) {
      if (pending) { if (cursor) queuedCursor = Math.max(queuedCursor, cursor); return; }
      if (document.hidden && !cursor) return;
      pending = true;
      try {
        const response = await fetch('/api/auctions/badge', {
          signal: controller.signal, cache: 'no-store',
          ...(cursor ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({cursor})} : {})
        });
        if (response.ok) {
          const state = await response.json();
          if (!controller.signal.aborted) publish(state.unread);
        }
      } catch { /* Retry on the next visible refresh. */ }
      finally {
        pending = false;
        // Jangan buang penanda mark-read yang tertunda saat refresh lain sedang berjalan.
        if (queuedCursor && !controller.signal.aborted) { const c = queuedCursor; queuedCursor = 0; void refresh(c); }
      }
    }
    const onList = (event: Event) => {
      if (document.hidden) return;
      const state = (event as CustomEvent<{cursor:number;unread:number}>).detail;
      if (state.cursor) void refresh(state.cursor);
      else publish(state.unread);
    };
    const poll = () => { if (page !== 'reverse-auction') void refresh(); };
    window.addEventListener('auction-list-visible', onList);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('online', poll);
    poll();
    const timer = window.setInterval(poll, 30000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('auction-list-visible', onList);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('online', poll);
    };
  }, [account, page]);
}
