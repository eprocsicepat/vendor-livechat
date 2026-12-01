import { useCallback, useEffect, useRef, useState } from 'react';
import {updateUnread} from '../unread';
import TopikPage, { type TopikContext, type TopikMessage, type TopikTopic } from './TopikPage';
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

async function apiJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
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
  const [messages, setMessages] = useState<TopikMessage[]>([]);
  const [context, setContext] = useState<TopikContext | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedTopicId;

  // Pilih topik sekaligus menyelaraskan URL, sehingga deep-link #/workspace/{id}
  // (mis. dari kartu Update) tetap konsisten saat refresh / kembali.
  const selectTopic = useCallback((id: string | null) => {
    setSelectedTopicId(id);
    const next = id ? `#/workspace/${encodeURIComponent(id)}` : '#/workspace';
    if (location.hash !== next) history.replaceState(null, '', next);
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

  const refreshTopics = useCallback(async () => {
    try {
      const data = await apiJson<{ topics: ApiTopic[]; total_unread: number }>('/api/workspace/topics');
      setTopics(data.topics.map(mapTopic));
      setTotalUnread(data.total_unread ?? 0);
      updateUnread(data.total_unread ?? 0,window.portalUnread?.chat||0);
    } catch {
      // Daftar topik bersifat polling; abaikan kegagalan sesaat.
    }
  }, []);

  const refreshMessages = useCallback(async (topicId: string) => {
    try {
      const data = await apiJson<{ context: TopikContext; messages: TopikMessage[]; read_cursor?: string | null }>(
        `/api/topics/${encodeURIComponent(topicId)}/messages`
      );
      if (selectedRef.current !== topicId) return;
      setMessages(data.messages ?? []);
      setContext(data.context ?? null);
      // Topik terbuka = dibaca: tandai pesan dibaca di server agar badge unread turun.
      if (data.read_cursor && !document.hidden) {
        void fetch(`/api/topics/${encodeURIComponent(topicId)}/read`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cursor: data.read_cursor }),
        })
          .then((response) => { if (response.ok) void refreshTopics(); })
          .catch(() => {});
      }
    } catch {
      // Abaikan kegagalan polling sesaat.
    }
  }, [refreshTopics]);

  useEffect(() => {
    void refreshTopics();
    const timer = window.setInterval(() => {if(!document.hidden)void refreshTopics();}, 60000);
    return () => window.clearInterval(timer);
  }, [refreshTopics]);

  useEffect(() => {
    if (!selectedTopicId) {
      setMessages([]);
      setContext(null);
      return;
    }
    setLoadingMessages(true);
    setMessages([]);
    void refreshMessages(selectedTopicId).finally(() => setLoadingMessages(false));
    const timer = window.setInterval(() => {
      if (!document.hidden && selectedRef.current) void refreshMessages(selectedRef.current);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [selectedTopicId, refreshMessages]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      const topicId = selectedRef.current;
      if (!topicId) return;
      const form = new FormData();
      form.set('body', text);
      const response = await fetch(`/api/topics/${encodeURIComponent(topicId)}/messages`, {
        method: 'POST',
        body: form,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error((data as { error?: string } | null)?.error || 'Gagal mengirim pesan.');
      const sent = (data as { message?: TopikMessage } | null)?.message;
      if (sent) setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      void refreshTopics();
    },
    [refreshTopics]
  );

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
      messages={messages}
      context={context}
      loadingMessages={loadingMessages}
      onSendMessage={handleSendMessage}
      onNavigate={onNavigate}
      onSignOut={onSignOut}
    />
  );
}