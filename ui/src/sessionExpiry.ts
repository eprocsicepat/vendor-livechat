// Never call /api/logout from a stale tab. The browser may now have a newer
// cookie from a different tab. Only discard this document and recheck on load.
export function watchSessionExpiry(session: {sessionExpiresAt?:number; serverTime?:number}) {
  const {sessionExpiresAt, serverTime} = session;
  if (!sessionExpiresAt || !Number.isFinite(sessionExpiresAt)) return;
  const started = Date.now();
  const monotonicStart = performance.now();
  const duration = sessionExpiresAt - (serverTime ?? started);
  let timer = 0;
  let stopped = false;
  function stop() {
    stopped = true;
    window.clearTimeout(timer);
    window.removeEventListener('pageshow', check);
    window.removeEventListener('focus', check);
    document.removeEventListener('visibilitychange', check);
  }
  function check() {
    if (stopped) return;
    window.clearTimeout(timer);
    // Timers may be suspended in a background tab or while a phone sleeps.
    const elapsed = Math.max(Date.now() - started, performance.now() - monotonicStart);
    if (elapsed < duration) {
      timer = window.setTimeout(check, Math.min(duration - elapsed, 86_400_000));
      return;
    }
    stop();
    document.documentElement.style.visibility = 'hidden';
    history.replaceState(null, '', '/#/login');
    location.reload();
  }
  window.addEventListener('pageshow', check);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  check();
  return stop;
}
