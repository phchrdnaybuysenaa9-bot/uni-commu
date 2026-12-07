import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { PostNotification } from './community-api';

type UnreadCounts = {
  unreadCount: number;
  unreadAnnouncementCount: number;
  latestUnreadAnnouncementId: string | null;
};
type Page = UnreadCounts & { items: PostNotification[]; nextCursor: string | null };
const emptyCounts: UnreadCounts = { unreadCount: 0, unreadAnnouncementCount: 0, latestUnreadAnnouncementId: null };
type Request = <T>(path: string, method?: string, data?: object) => Promise<T>;
export function usePostNotifications(request: Request, enabled: boolean) {
  const [items, setItems] = useState<PostNotification[]>([]);
  const [unread, setUnread] = useState(emptyCounts);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(enabled);
  const refreshVersion = useRef(0);
  const apply = useCallback((page: Page, append = false) => {
    setItems((old) =>
      append
        ? [
            ...old.filter(
              (item) => !page.items.some((next) => next.id === item.id),
            ),
            ...page.items,
          ]
        : page.items,
    );
    setCursor(page.nextCursor);
    setUnread(page);
    setError('');
  }, []);
  const refresh = useCallback(() => {
    const version = ++refreshVersion.current;
    return request<Page>('/notifications')
      .then(page => { if (version === refreshVersion.current) apply(page); })
      .catch(error => {
        if (version === refreshVersion.current) {
          setError(error instanceof Error ? error.message : 'โหลดการแจ้งเตือนไม่ได้');
        }
      })
      .finally(() => { if (version === refreshVersion.current) setLoading(false); });
  }, [request, apply]);
  const readAnnouncements = useCallback(async (postIds: string[]) => {
    try {
      for (let start = 0; start < postIds.length; start += 100) {
        const batch = postIds.slice(start, start + 100);
        const counts = await request<UnreadCounts>('/notifications/announcements/read', 'PUT', { postIds: batch });
        const marked = new Set(batch);
        refreshVersion.current++;
        setUnread(counts);
        setItems(old => old.map(item => item.kind === 'announcement' && marked.has(item.postId) ? { ...item, read: true } : item));
      }
      void refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'ทำเครื่องหมายอ่านแล้วไม่ได้');
    }
  }, [request, refresh]);
  const forgetPostNotifications = useCallback((postId: string) => {
    setItems(old => old.filter(item => item.postId !== postId));
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 15000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [enabled, refresh]);
  return {
    postNotifications: items,
    postUnread: unread.unreadCount,
    unreadAnnouncementCount: unread.unreadAnnouncementCount ?? 0,
    latestUnreadAnnouncementId: unread.latestUnreadAnnouncementId,
    notificationsError: error,
    notificationsLoading: loading,
    refreshNotifications: refresh,
    readAnnouncements,
    moreNotifications: async () => {
      if (!cursor) return;
      const version = refreshVersion.current;
      try {
        const page = await request<Page>(`/notifications?cursor=${encodeURIComponent(cursor)}`);
        if (version === refreshVersion.current) apply(page, true);
      } catch (e) {
        if (version === refreshVersion.current) setError(e instanceof Error ? e.message : 'โหลดการแจ้งเตือนเพิ่มไม่ได้');
      }
    },
    hasMoreNotifications: !!cursor,
    readNotification: async (id?: string) => {
      try {
        const data = await request<UnreadCounts>(
          id ? `/notifications/${id}/read` : '/notifications/read',
          'PUT',
        );
        setItems((old) =>
          old.map((item) =>
            !id || item.id === id ? { ...item, read: true } : item,
          ),
        );
        refreshVersion.current++;
        setUnread(data);
        void refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'ทำเครื่องหมายอ่านแล้วไม่ได้');
      }
    },
    forgetPostNotifications,
  };
}
