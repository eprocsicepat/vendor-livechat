import type { TopikContext, TopikMessage } from './components/TopikPage';

type Page = {
  context: TopikContext;
  messages: TopikMessage[];
  older_before: string | null;
  next_cursor: string | null;
  read_cursor: string | null;
  has_more: boolean;
};

export type TopicHistory = {
  messages: TopikMessage[];
  context: TopikContext | null;
  hasOlder: boolean;
  loading: boolean;
  loadingOlder: boolean;
  error: string;
};

export const emptyHistory: TopicHistory = {
  messages: [], context: null, hasOlder: false, loading: true, loadingOlder: false, error: '',
};

function compare(a: TopikMessage, b: TopikMessage) {
  return a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function mergeTopicMessages(current: TopikMessage[], incoming: TopikMessage[], checked: string[] = []) {
  if (!incoming.length && !checked.length) return current;
  const byId = new Map(current.map(row => [row.id, row]));
  for (const id of checked) byId.delete(id);
  for (const row of incoming) byId.set(row.id, row);
  return [...byId.values()].sort(compare);
}

// Each open topic owns its cursors, request queue and subscription. A response from
// a previous topic can never overwrite the new topic's messages.
export function watchTopic(topicId: string, publish: (view: TopicHistory) => void, onRead: () => void) {
  const controller = new AbortController();
  const signal = controller.signal;
  const endpoint = '/api/topics/' + encodeURIComponent(topicId);
  let view = { ...emptyHistory };
  let after: string | null = null;
  let before: string | null = null;
  let loadedOlder = false;
  let refreshAll = true;
  let olderRequested = false;
  let queued = false;
  let busy = false;
  let socket: WebSocket | null = null;
  let nextConnect = 0;
  let retryDelay = 1000;
  let lastFull = 0;
  let lastRefresh = 0;
  let accessEpoch = 0;
  const changes = new Set<string>();
  const unread = new Set<string>();
  // A request started before a confirmed permanent deletion may still return
  // that row. Keep it out of every page until this topic watcher is closed.
  const deletedIds = new Set<string>();

  function show(fields: Partial<TopicHistory>) {
    if (fields.messages && deletedIds.size) {
      fields.messages = fields.messages.filter(row => !deletedIds.has(row.id));
    }
    view = { ...view, ...fields };
    publish(view);
  }

  async function page(params: URLSearchParams) {
    const epoch = accessEpoch;
    const response = await fetch(endpoint + '/messages?' + params, { signal });
    const data = await response.json().catch(() => null);
    if (epoch !== accessEpoch || signal.aborted) throw new DOMException('Superseded', 'AbortError');
    if (!response.ok || !data) {
      if ([401, 403, 404].includes(response.status)) {
        before = after = null;
        loadedOlder = false;
        refreshAll = true;
        unread.clear();
        show({ ...emptyHistory, loading: false });
      }
      throw Error(data?.error || 'Gagal memuat percakapan.');
    }
    return data as Page;
  }

  function rememberRead(data: Page) {
    if (!data.read_cursor) return;
    for (const id of JSON.parse(data.read_cursor) as string[]) {
      if (!deletedIds.has(id)) unread.add(id);
    }
  }

  async function markVisibleRead() {
    const header = document.querySelector<HTMLElement>('[data-active-topic]');
    if (!unread.size || document.hidden || header?.dataset.activeTopic !== topicId || !header.getClientRects().length) return;
    const ids = [...unread].slice(0, 500);
    const response = await fetch(endpoint + '/read', {
      signal, method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cursor: JSON.stringify(ids) }),
    });
    if (response.ok && !signal.aborted) {
      ids.forEach(id => unread.delete(id));
      onRead();
      if (unread.size) queued = true;
    }
  }

  async function snapshot() {
    // Reconcile older pages too if socket events could have been missed.
    const oldest = loadedOlder ? view.messages[0] : null;
    const latest = await page(new URLSearchParams());
    let rows = latest.messages;
    let cursor = latest.older_before;
    rememberRead(latest);
    while (oldest && cursor && rows.length && compare(rows[0], oldest) > 0) {
      const older = await page(new URLSearchParams({ before: cursor }));
      rows = [...older.messages, ...rows];
      cursor = older.older_before;
      rememberRead(older);
    }
    if (signal.aborted) return;
    after = latest.next_cursor;
    before = cursor;
    lastFull = Date.now();
    show({ messages: rows, context: latest.context, hasOlder: !!before, loading: false, error: '' });
  }

  async function update() {
    if (refreshAll || !after) {
      refreshAll = false;
      try { await snapshot(); } catch (error) { refreshAll = true; throw error; }
      if (olderRequested && before) queued = true;
      if (!before) olderRequested = false;
    } else if (olderRequested && before) {
      olderRequested = false;
      const older = await page(new URLSearchParams({ before }));
      if (signal.aborted) return;
      before = older.older_before;
      loadedOlder = true;
      rememberRead(older);
      show({ messages: mergeTopicMessages(view.messages, older.messages), hasOlder: !!before, error: '' });
    } else {
      const ids = [...changes].slice(0, 100);
      ids.forEach(id => changes.delete(id));
      const params = new URLSearchParams({ after });
      if (ids.length) params.set('include', JSON.stringify(ids));
      let delta: Page;
      try { delta = await page(params); } catch (error) {
        ids.forEach(id => changes.add(id));
        throw error;
      }
      if (signal.aborted) return;
      after = delta.next_cursor;
      rememberRead(delta);
      show({ messages: mergeTopicMessages(view.messages, delta.messages, ids), context: delta.context, error: '' });
      queued ||= delta.has_more;
    }
    // A page request can take priority over rechecking a moderated message.
    if (after && changes.size) queued = true;
    if (!signal.aborted) await markVisibleRead();
  }

  async function refresh() {
    if (signal.aborted || document.hidden) return;
    if (busy) { queued = true; return; }
    busy = true;
    lastRefresh = Date.now();
    try {
      do {
        queued = false;
        await update();
      } while (queued && !document.hidden && !signal.aborted);
    } catch (error) {
      if (!signal.aborted && !(error instanceof DOMException && error.name === 'AbortError')) {
        show({ loading: false, error: error instanceof Error ? error.message : 'Gagal memuat percakapan.' });
      }
    } finally {
      busy = false;
      if (!signal.aborted && view.loadingOlder) show({ loadingOlder: false });
      if (queued && !signal.aborted && !document.hidden) void refresh();
    }
  }

  function connect() {
    if (signal.aborted || document.hidden || socket || !navigator.onLine || Date.now() < nextConnect) return;
    const url = new URL(endpoint + '/ws', location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(url);
    socket.onopen = () => {
      retryDelay = 1000;
      refreshAll = true;
      void refresh();
    };
    socket.onmessage = event => {
      if (event.data === 'pong') return;
      let change: {type?: string; messageId?: string};
      try { change = JSON.parse(event.data); } catch { return; }
      if (change.type === 'message' || change.type === 'moderation') {
        if (change.messageId) changes.add(change.messageId);
      } else {
        refreshAll = true;
      }
      void refresh();
    };
    socket.onclose = event => {
      socket = null;
      if (signal.aborted) return;
      nextConnect = Date.now() + retryDelay;
      retryDelay = Math.min(60000, retryDelay * 2);
      if (event.code === 1008) {
        accessEpoch++;
        refreshAll = true;
        changes.clear();
        unread.clear();
        show({ ...emptyHistory });
        void refresh();
      }
    };
  }

  function poll(force = false) {
    if (document.hidden) return;
    connect();
    if (!force && socket?.readyState === WebSocket.OPEN && !unread.size && Date.now() - lastRefresh < 30000) return;
    if (socket?.readyState !== WebSocket.OPEN && Date.now() - lastFull > 30000) refreshAll = true;
    void refresh();
  }

  connect();
  const initial = window.setTimeout(() => { if (view.loading && !busy) void refresh(); }, 150);
  const timer = window.setInterval(() => poll(), 6000);
  const resume = () => poll(true);
  document.addEventListener('visibilitychange', resume);
  return {
    refresh,
    reconcile(messageId: string, deleted = false) {
      if (signal.aborted || !messageId) return;
      if (deleted) {
        deletedIds.add(messageId);
        unread.delete(messageId);
        show({ messages: view.messages });
      }
      changes.add(messageId);
      return refresh();
    },
    append(message: TopikMessage) {
      if (view.context) show({ messages: mergeTopicMessages(view.messages, [message]) });
      changes.add(message.id);
      void refresh();
    },
    loadOlder() {
      if (!before || view.loadingOlder) return;
      olderRequested = true;
      show({ loadingOlder: true });
      void refresh();
    },
    stop() {
      controller.abort();
      window.clearInterval(timer);
      window.clearTimeout(initial);
      document.removeEventListener('visibilitychange', resume);
      if (socket) {
        socket.onopen = socket.onmessage = socket.onclose = null;
        socket.close();
      }
    },
  };
}
