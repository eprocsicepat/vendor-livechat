import type {PageRoute} from '../../types/chat';

interface NavigationSession {
  role: string;
  activePage: PageRoute;
  userName: string;
  userAvatarUrl?: string;
  initials: string;
  profileOpen: boolean;
  snow: boolean;
  unread: {auction: number; topic: number; chat: number};
  onNavigate(page: PageRoute): void;
  onProfile(): void;
}

export function navigation(): {
  sync(owner: object, session: NavigationSession, permissions: readonly PageRoute[]): void;
  detach(owner: object): void;
};
