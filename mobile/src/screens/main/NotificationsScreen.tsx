import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { NotificationDto, NotificationType } from '@foodmap/shared-types';
import type { MainStackParamList } from '../../navigation/types';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationsInfinite,
} from '../../hooks/useNotifications';
import { formatRelativeDate } from '../../lib/format';
import { resolveNotificationTarget } from '../../lib/notificationNavigation';
import { useTheme, type ThemeColors } from '../../theme/ThemeContext';
import { FONT_FAMILY } from '../../theme/fonts';

type Props = NativeStackScreenProps<MainStackParamList, 'Notifications'>;

const PAGE_SIZE = 20;
// A filtered tab keeps pulling pages until it has at least this many rows
// (enough to fill the screen so onEndReached can take over) or runs out.
const MIN_VISIBLE_ROWS = 12;

type Filter = 'all' | 'unread' | 'reviews' | 'places';

// Same buckets as web's /notifications tabs. Like web, the tabs filter the
// page already loaded rather than asking the backend for a typed list.
const REVIEW_TYPES: NotificationType[] = ['moderation_result', 'review_helpful_vote', 'review_helpful_milestone', 'review_reply'];
const PLACE_TYPES: NotificationType[] = ['contribution_status', 'restaurant_hours_changed'];

const FILTERS: { value: Filter; labelKey: string; emptyKey: string }[] = [
  { value: 'all', labelKey: 'notifications.tabAll', emptyKey: 'notifications.emptyText' },
  { value: 'unread', labelKey: 'notifications.tabUnread', emptyKey: 'notifications.emptyUnread' },
  { value: 'reviews', labelKey: 'notifications.tabReviews', emptyKey: 'notifications.emptyReviews' },
  { value: 'places', labelKey: 'notifications.tabPlaces', emptyKey: 'notifications.emptyPlaces' },
];

const TYPE_ICONS: Record<NotificationType, keyof typeof Ionicons.glyphMap> = {
  moderation_result: 'star',
  report_resolved: 'checkmark-circle-outline',
  contribution_status: 'location-outline',
  moderation_queue_new: 'alert-circle-outline',
  review_helpful_vote: 'thumbs-up-outline',
  review_helpful_milestone: 'star',
  restaurant_hours_changed: 'time-outline',
  new_follower: 'person-add-outline',
  review_reply: 'chatbubble-outline',
};

function matchesFilter(notification: NotificationDto, filter: Filter): boolean {
  switch (filter) {
    case 'unread':
      return !notification.isRead;
    case 'reviews':
      return REVIEW_TYPES.includes(notification.type);
    case 'places':
      return PLACE_TYPES.includes(notification.type);
    default:
      return true;
  }
}

function NotificationRow({
  notification,
  onPress,
  colors,
}: {
  notification: NotificationDto;
  onPress: () => void;
  colors: ThemeColors;
}) {
  const styles = createStyles(colors);
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <View style={[styles.typeIcon, !notification.isRead ? styles.typeIconUnread : null]}>
        <Ionicons
          name={TYPE_ICONS[notification.type] ?? 'notifications-outline'}
          size={16}
          color={!notification.isRead ? colors.primary : colors.textTertiary}
        />
      </View>
      <View style={styles.rowBody}>
        <Text style={[styles.title, !notification.isRead && styles.titleUnread]} numberOfLines={2}>
          {notification.payload.title}
        </Text>
        <Text style={styles.body} numberOfLines={3}>
          {notification.payload.body}
        </Text>
        <Text style={styles.date}>{formatRelativeDate(notification.createdAt)}</Text>
      </View>
      {!notification.isRead ? (
        <Ionicons name="ellipse" size={8} color={colors.primary} style={styles.trailingDot} />
      ) : null}
    </Pressable>
  );
}

/**
 * Notifications screen per build-prompts/08. Reachable only from
 * ProfileScreen's menu (post-login) — same MainStack-only-when-authenticated
 * architecture as Favorites/Settings, so no AuthGateModal guard needed.
 *
 * No real producer exists yet (Module 7's moderation queue) — see
 * backend/prisma/seed-notifications.ts for how to seed demo rows against a
 * real test account for manual verification.
 */
export function NotificationsScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>('all');
  const notificationsQuery = useNotificationsInfinite(PAGE_SIZE);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const pages = notificationsQuery.data?.pages;
  const allItems = useMemo(() => pages?.flatMap((p) => p.items) ?? [], [pages]);
  const items = useMemo(() => allItems.filter((n) => matchesFilter(n, filter)), [allItems, filter]);
  const activeFilter = FILTERS.find((f) => f.value === filter) ?? FILTERS[0];
  const showEmpty = notificationsQuery.isSuccess && allItems.length === 0;
  // Latest page's count — the freshest server value.
  const unreadCount = pages?.[pages.length - 1]?.unreadCount ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = notificationsQuery;

  // A filtered tab can be empty on the loaded pages while later pages still
  // hold matches — keep fetching until the tab has enough rows or the list
  // is exhausted. "Chưa đọc" knows its exact target (unreadCount), so it
  // stops as soon as every unread one is loaded instead of paging to the end.
  const needsMore =
    filter !== 'all' &&
    items.length < MIN_VISIBLE_ROWS &&
    !(filter === 'unread' && items.length >= unreadCount);
  useEffect(() => {
    if (needsMore && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [needsMore, hasNextPage, isFetchingNextPage, fetchNextPage]);

  function handleEndReached() {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }

  // Web's "Đọc hết" — only offered while something is actually unread.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight:
        unreadCount > 0
          ? () => (
              <Pressable
                onPress={() => markAllRead.mutate()}
                disabled={markAllRead.isPending}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={[styles.headerAction, markAllRead.isPending ? styles.headerActionDisabled : null]}>
                  {t('notifications.markAllRead')}
                </Text>
              </Pressable>
            )
          : undefined,
    });
  }, [navigation, unreadCount, markAllRead, styles.headerAction, styles.headerActionDisabled, t]);

  function handlePress(notification: NotificationDto) {
    if (!notification.isRead) {
      markRead.mutate(notification.id);
    }
    const target = resolveNotificationTarget(notification.payload.deepLink);
    if (target) {
      navigation.navigate(...target);
    }
  }

  if (notificationsQuery.isLoading) {
    return (
      <View style={styles.centeredContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (notificationsQuery.isError) {
    return (
      <View style={styles.centeredContainer}>
        <Text style={styles.errorTitle}>{t('common.noConnectionTitle')}</Text>
        <Text style={styles.errorBody}>{t('notifications.errorBody')}</Text>
        <Pressable style={styles.retryButton} onPress={() => notificationsQuery.refetch()}>
          <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  if (showEmpty) {
    return (
      <View style={styles.centeredContainer}>
        <Text style={styles.emptyText}>{t('notifications.emptyText')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <NotificationRow notification={item} onPress={() => handlePress(item)} colors={colors} />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          <View style={styles.tabsRow}>
            {FILTERS.map((f) => (
              <Pressable
                key={f.value}
                style={[styles.tab, filter === f.value ? styles.tabActive : null]}
                onPress={() => setFilter(f.value)}
                accessibilityRole="tab"
                accessibilityState={{ selected: filter === f.value }}
              >
                <Text style={[styles.tabText, filter === f.value ? styles.tabTextActive : null]}>
                  {t(f.labelKey)}
                  {f.value === 'unread' && unreadCount > 0 ? ` (${unreadCount})` : ''}
                </Text>
              </Pressable>
            ))}
          </View>
        }
        // Empty text only once there's nothing left to fetch — otherwise a
        // tab that's still auto-loading would flash "Không có…" first.
        ListEmptyComponent={
          needsMore && hasNextPage ? null : <Text style={styles.tabEmptyText}>{t(activeFilter.emptyKey)}</Text>
        }
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        refreshing={notificationsQuery.isRefetching && !isFetchingNextPage}
        onRefresh={() => notificationsQuery.refetch()}
        ListFooterComponent={
          isFetchingNextPage ? <ActivityIndicator style={styles.footerSpinner} color={colors.primary} /> : null
        }
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    centeredContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
      paddingHorizontal: 32,
    },
    errorTitle: { fontSize: 18, fontFamily: FONT_FAMILY.bodyBold, color: colors.error, marginBottom: 8 },
    errorBody: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', marginBottom: 20 },
    retryButton: { backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 24 },
    retryButtonText: { color: colors.onPrimary, fontFamily: FONT_FAMILY.buttonSemiBold },
    emptyText: { fontSize: 15, color: colors.textTertiary, fontFamily: FONT_FAMILY.bodySemiBold, textAlign: 'center' },
    row: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
    typeIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    typeIconUnread: { backgroundColor: colors.primarySurface },
    tabsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
    tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surfaceAlt },
    tabActive: { backgroundColor: colors.primary },
    tabText: { fontSize: 12, color: colors.textSecondary, fontFamily: FONT_FAMILY.bodySemiBold },
    tabTextActive: { color: colors.onPrimary },
    tabEmptyText: { fontSize: 14, color: colors.textTertiary, textAlign: 'center', paddingVertical: 40, fontFamily: FONT_FAMILY.body },
    rowBody: { flex: 1 },
    title: { fontSize: 14, fontFamily: FONT_FAMILY.bodySemiBold, color: colors.textPrimary },
    titleUnread: { fontFamily: FONT_FAMILY.bodyBold, color: colors.textPrimary },
    body: { fontSize: 13, color: colors.textSecondary, marginTop: 4, lineHeight: 18, fontFamily: FONT_FAMILY.body },
    date: { fontSize: 11, color: colors.textTertiary, marginTop: 6, fontFamily: FONT_FAMILY.meta },
    trailingDot: { marginTop: 6 },
    separator: { height: 1, backgroundColor: colors.divider, marginHorizontal: 16 },
    footerSpinner: { paddingVertical: 20 },
    headerAction: { fontSize: 14, color: colors.primary, fontFamily: FONT_FAMILY.bodySemiBold },
    headerActionDisabled: { opacity: 0.4 },
  });
