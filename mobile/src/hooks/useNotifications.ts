import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationListResponse } from '@foodmap/shared-types';
import { notificationsApi } from '../api/notifications';

const DEFAULT_PAGE_SIZE = 20;

/** `GET /me/notifications` — paginated, includes `unreadCount` alongside the page's items. */
export function useNotificationsList(page: number, pageSize = DEFAULT_PAGE_SIZE) {
  return useQuery<NotificationListResponse>({
    queryKey: ['notifications', page, pageSize],
    queryFn: () => notificationsApi.list({ page, pageSize }),
  });
}

/**
 * Infinite-scroll variant for NotificationsScreen — pages append as the list
 * scrolls, so the tab filters (which run client-side, the backend has no
 * type filter) see every loaded notification instead of one 20-item page.
 * Shares the `['notifications']` prefix, so read/read-all invalidation
 * refreshes it too.
 */
export function useNotificationsInfinite(pageSize = DEFAULT_PAGE_SIZE) {
  return useInfiniteQuery<NotificationListResponse>({
    queryKey: ['notifications', 'infinite', pageSize],
    queryFn: ({ pageParam }) => notificationsApi.list({ page: pageParam as number, pageSize }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page * lastPage.pageSize < lastPage.total ? lastPage.page + 1 : undefined,
  });
}

/** `PATCH /me/notifications/:id/read` — invalidates every cached notifications page so `unreadCount`/`isRead` stay in sync. */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

/** `PATCH /me/notifications/read-all` — web's "Đọc hết" button. */
export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}
