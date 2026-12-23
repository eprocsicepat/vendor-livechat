import { useCallback, useEffect, useRef, useState } from 'react';
import {updateUnread} from '../unread';
import {registerTopicUnreadSource} from '../topicUnreadSource';
import {emptyHistory, watchTopic, type TopicHistory} from '../topicHistory';
import TopikPage, { type TopikMessage, type TopikTopic } from './TopikPage';
import type { PageRoute, ProcurementMember, VendorContact } from '../types/chat';

type Person = { id: string; name: string; role: 'vendor' | 'procurement' | 'admin' };

interface TopikRealProps {
  person: Person;
  vendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  onNavigate: (page: PageRoute) => void;
  onSignOut?: () => void;
}

type ApiTopic = {
  topic_id: string;
  topic_title: string;
  topic_description: string | null;
  topic_status: string;
  project_id: string;
  project_name: string;
  project_category: string | null;
  project_status: string;
  message_count: number | null;
  last_activity: number | null;
  last_message: string | null;
  unread_count: number;
  can_read: boolean;
  is_private: boolean;
  is_pinned: boolean;
};

async function apiJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error((data as { error?: string } | null)?.error || 'Permintaan gagal.');
  return data as T;
}

function mapTopic(t: ApiTopic): TopikTopic {
  return {
    id: t.topic_id,
    title: t.topic_title,
    description: t.topic_description ?? '',
    status: t.topic_status,
    projectId: t.project_id,
    projectName: t.project_name,
    projectCategory: t.project_category ?? '',
    projectStatus: t.project_status,
    messageCount: t.message_count ?? 0,
    lastActivity: t.last_activity,
    lastMessage: t.last_message,
    unreadCount: t.unread_count ?? 0,
    canRead: t.can_read,
    isPrivate: t.is_private,
    isPinned: t.is_pinned,
  };
}

function topicIdFromRoute(): string | null {
  const m = /^#\/workspace\/([\w-]+)/.exec(location.hash);
  return m ? decodeURIComponent(m[1]) : null;
}

export default function TopikReal({ person, vendors, procurementMembers, onNavigate, onSignOut }: TopikRealProps) {
  const simulationRole = person.role === 'vendor' ? 'vendor' : 'procurement';
  const [topics, setTopics] = useState<TopikTopic[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(topicIdFromRoute);
  const [historyView, setHistoryView] = useState<{topicId: string; history: TopicHistory} | null>(null);
  const active = useRef<{topicId: string; watcher: ReturnType<typeof watchTopic>} | null>(null);
  const reloadDirectory = useRef<((invalidate?: boolean) => Promise<number>) | null>(null);
  const refreshTopics = useCallback(() => { void reloadDirectory.current?.(true).catch(() => {}); }, []);
  const history = historyView?.topicId === selectedTopicId ? historyView?.history : null;

  // Pilih topik sekaligus menyelaraskan URL, sehingga deep-link #/workspace/{id}
  // (mis. dari kartu Update) tetap konsisten saat refresh / kembali.
  const selectTopic = useCallback((id: string | null) => {
    setSelectedTopicId(id);
    const next = id ? `#/workspace/${encodeURIComponent(id)}` : '#/workspace';
    if (location.hash !== next) window.history.replaceState(null, '', next);
  }, []);

  // Navigasi hash dari luar (kartu Update menyetel location.hash induk) ikut memilih topik.
  useEffect(() => {
    const sync = () => {
      const id = topicIdFromRoute();
      setSelectedTopicId((prev) => (prev === id ? prev : id));
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let pending: Promise<number> | null = null;
    let dirty = false;
    async function load() {
      let count = 0;
      do {
        dirty = false;
        const data = await apiJson<{ topics: ApiTopic[]; total_unread: number }>('/api/workspace/topics', controller.signal);
        if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        count = data.total_unread ?? 0;
        if (!dirty) {
          setTopics(data.topics.map(mapTopic));
          setTotalUnread(count);
          updateUnread(count, window.portalUnread?.chat || 0);
        }
      } while (dirty);
      return count;
    }
    function refresh(invalidate = false) {
      if (pending) { dirty ||= invalidate; return pending; }
      pending = load().finally(() => { pending = null; });
      return pending;
    }
    reloadDirectory.current = refresh;
    const unregister = registerTopicUnreadSource(person.id, () => refresh(true));
    void refresh().catch(() => {});
    const timer = window.setInterval(() => { if (!document.hidden) void refresh().catch(() => {}); }, 60000);
    return () => {
      controller.abort();
      unregister();
      reloadDirectory.current = null;
      window.clearInterval(timer);
    };
  }, [person.id]);

  useEffect(() => {
    if (!selectedTopicId) { setHistoryView(null); return; }
    let stopped = false;
    const topicId = selectedTopicId;
    setHistoryView({ topicId, history: emptyHistory });
    const watcher = watchTopic(topicId, history => {
      if (!stopped) setHistoryView({ topicId, history });
    }, refreshTopics);
    active.current = { topicId, watcher };
    return () => {
      stopped = true;
      active.current = null;
      watcher.stop();
    };
  }, [selectedTopicId, refreshTopics]);

  const handleSendMessage = useCallback(
    async (topicId: string, text: string) => {
      const form = new FormData();
      form.set('body', text);
      const response = await fetch(`/api/topics/${encodeURIComponent(topicId)}/messages`, {
        method: 'POST',
        body: form,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error((data as { error?: string } | null)?.error || 'Gagal mengirim pesan.');
      const sent = (data as { message?: TopikMessage } | null)?.message;
      if (sent && active.current?.topicId === topicId) active.current.watcher.append(sent);
      void refreshTopics();
    },
    [refreshTopics]
  );

  async function deleteVendorMessage(topicId: string, messageId: string) {
    const message = history?.messages.find(row => row.id === messageId);
    if (person.role !== 'admin' || message?.senderRole !== 'vendor' ||
        active.current?.topicId !== topicId || topicId !== selectedTopicId || topicIdFromRoute() !== topicId) {
      throw Error('Pesan atau akses sudah berubah. Periksa kembali topik ini.');
    }
    let deleted = false;
    const uncertain = 'Penghapusan belum terkonfirmasi. Periksa kembali pesan sebelum mencoba lagi.';
    try {
      const response = await fetch('/api/messages/' + encodeURIComponent(messageId) + '/moderate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibility: 'deleted' }),
        signal: AbortSignal.timeout(20000),
      }).catch(() => { throw Error(uncertain); });
      const data = await response.json().catch(() => null);
      // The Worker can commit the deletion before cleaning up attachment storage.
      if (response.status === 503 && data?.error === 'Pesan terhapus. Penyimpanan lampiran belum tersedia untuk pembersihan.') {
        deleted = true;
        return data.error as string;
      }
      if (!response.ok || data?.ok !== true) {
        if (response.status === 404) throw Error('Pesan sudah tidak tersedia.');
        if (response.status === 401 || response.status === 403) throw Error('Akses ditolak. Periksa kembali sesi Superadmin.');
        throw Error(uncertain);
      }
      deleted = true;
      return 'Pesan vendor telah dihapus.';
    } finally {
      if (active.current?.topicId === topicId) active.current.watcher.reconcile(messageId, deleted);
      refreshTopics();
    }
  }

  return (
    <TopikPage
      userName={person.name}
      userRoleLabel={person.role === 'admin' ? 'Super Admin' : person.role === 'procurement' ? 'Procurement' : person.name}
      simulationRole={simulationRole}
      activeVendorId={person.role === 'vendor' ? person.id : vendors[0]?.id ?? ''}
      activeProcurementId={person.role === 'procurement' ? person.id : procurementMembers[0]?.id ?? ''}
      vendors={vendors}
      procurementMembers={procurementMembers}
      onTopicCreated={topic=>{setTopics(prev=>[topic,...prev.filter(t=>t.id!==topic.id)]);selectTopic(topic.id);void refreshTopics()}}
      topics={topics}
      totalUnread={totalUnread}
      selectedTopicId={selectedTopicId}
      onSelectTopic={selectTopic}
      messages={history?.messages ?? emptyHistory.messages}
      context={history?.context ?? null}
      loadingMessages={Boolean(selectedTopicId && (!history || history.loading))}
      historyError={history?.error ?? ''}
      onRetry={() => void active.current?.watcher.refresh()}
      hasOlder={history?.hasOlder ?? false}
      loadingOlder={history?.loadingOlder ?? false}
      onLoadOlder={() => active.current?.watcher.loadOlder()}
      onSendMessage={handleSendMessage}
      onDeleteVendorMessage={person.role === 'admin' ? deleteVendorMessage : undefined}
      onNavigate={onNavigate}
      onSignOut={onSignOut}
    />
  );
}
