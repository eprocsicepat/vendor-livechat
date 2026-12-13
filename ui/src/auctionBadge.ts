import {useEffect} from 'react';

let count = 0;
export const getAuctionBadge = () => count;

function publish(value: number) {
  if (Number.isSafeInteger(value) && value >= 0 && count !== value) {
    count = value;
    window.dispatchEvent(new Event('portal-unread'));
  }
}

// Only a completed network request can confirm the viewer. UI badge events cannot.
export type BeginViewerCheck = () => (id?: string, role?: string) => void;

export function useAuctionBadge(account: string | undefined, page: string, beginViewerCheck?: BeginViewerCheck) {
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
      const confirm = cursor ? undefined : beginViewerCheck?.();
      try {
        const response = await fetch('/api/auctions/badge', {
          signal: controller.signal, cache: 'no-store',
          ...(confirm ? {headers: {'X-Portal-Viewer': '1'}} : {}),
          ...(cursor ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({cursor})} : {})
        });
        if (response.ok) {
          const state = await response.json();
          if (!controller.signal.aborted) {
            confirm?.(state.viewer?.id, state.viewer?.role);
            publish(state.unread);
          }
        } else if (!controller.signal.aborted) confirm?.();
      } catch {
        if (!controller.signal.aborted) confirm?.();
      }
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
  }, [account, page, beginViewerCheck]);
}
