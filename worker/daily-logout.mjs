// Jakarta uses UTC+7. The first enforced cutoff is 21 December 2026 00:01 WIB.
// Keep already signed-in users until that instant, not just until deployment.
export const FIRST_LOGOUT = Date.UTC(2026, 11, 20, 17, 1);
export const LOGOUT_CRON = "1 17 * * *";
const DAY = 86_400_000;
const LEGACY_PERSISTENT = 253402300799000;
const IDLE = 3_600_000;

export function nextLogout(at) {
  const periods = Math.floor((at - FIRST_LOGOUT) / DAY);
  return FIRST_LOGOUT + Math.max(0, periods + 1) * DAY;
}

// Shared by HTTP, presence, support, notifications and WebSocket authorization.
// Alias/time arguments are internal SQL identifiers or numbered placeholders.
// Recheck creation time even if an old long-lived row has not been swept yet.
export function sessionWindow(alias, at, idleSince = `${at} - ${IDLE}`) {
  const expiry = alias + ".expires_at";
  return `${expiry} > ${at}
    AND (${at} < ${FIRST_LOGOUT} OR ${alias}.created_at >= ${at} - ((${at} - ${FIRST_LOGOUT}) % ${DAY}))
    AND (${expiry} = ${LEGACY_PERSISTENT} OR ${expiry} % ${DAY} = ${FIRST_LOGOUT % DAY}
      OR COALESCE(${alias}.last_activity, ${alias}.created_at) > ${idleSince})`;
}

export function sessionDeadline(created, expiry, activity) {
  const cutoff = nextLogout(created);
  const fixed = expiry === LEGACY_PERSISTENT || expiry === cutoff;
  return Math.min(expiry, cutoff, fixed ? Infinity : activity + IDLE);
}

export function socketExpired(attachment, at) {
  // Directory sockets opened on an older Worker have no stored deadline.
  if (attachment?.directory && !attachment.tokenHash) return false;
  const expiry = attachment?.expiresAt;
  if (expiry === LEGACY_PERSISTENT || (attachment?.directory && !expiry)) return at >= FIRST_LOGOUT;
  return !Number.isSafeInteger(expiry) || expiry <= at;
}

export async function expireOlderSessions(db, scheduledTime) {
  const boundary = nextLogout(scheduledTime) - DAY;
  if (boundary < FIRST_LOGOUT) return;
  // New rows already have an absolute deadline. Only clamp old unbounded rows.
  // Never revoke a new login if the trigger runs late, is retried or overlaps.
  await db.prepare("UPDATE sessions SET expires_at = ?1 WHERE created_at < ?1 AND expires_at > ?1")
    .bind(boundary).run();
}
