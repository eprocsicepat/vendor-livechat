type Source = { accountId: string; refresh: () => Promise<number> };
let source: Source | undefined;

export function registerTopicUnreadSource(accountId: string, refresh: Source['refresh']) {
  const active = { accountId, refresh };
  source = active;
  return () => { if (source === active) source = undefined; };
}

export function topicUnreadFromDirectory(accountId: string) {
  return source?.accountId === accountId ? source.refresh() : undefined;
}
