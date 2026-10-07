import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openIssue, useUnreadCount } from '@/components/domain';
import { EmptyState, ErrorState, LoadingState, OfflineBanner, PageDecor, PageHeader } from '@/components/ui';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { notificationStrings } from '@/i18n/strings/account';
import { api, errorMessage } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { colors, fonts, gutter, radius, space, type } from '@/theme';
import type { AppNotification, Page } from '@/types';

const LIST_KEY = ['notifications', 'list'];

export default function NotificationsScreen() {
  const t = useT(notificationStrings);
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const queryClient = useQueryClient();
  const unread = useUnreadCount();

  const notifications = useInfiniteQuery({
    queryKey: LIST_KEY,
    queryFn: ({ pageParam }) => api.listNotifications({ page: pageParam, page_size: 20 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });

  const markLocally = (predicate: (n: AppNotification) => boolean) =>
    queryClient.setQueryData<{ pages: Page<AppNotification>[]; pageParams: unknown[] }>(LIST_KEY, (old) =>
      old
        ? { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map((n) => (predicate(n) ? { ...n, read: true } : n)) })) }
        : old,
    );

  const markRead = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onMutate: (id) => markLocally((n) => n.id === id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAll = useMutation({
    mutationFn: api.markAllNotificationsRead,
    onMutate: () => markLocally(() => true),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const items = notifications.data?.pages.flatMap((p) => p.items) ?? [];

  const openNotification = (notification: AppNotification) => {
    if (!notification.read && online) markRead.mutate(notification.id);
    if (notification.issue_id) openIssue(notification.issue_id);
  };

  return (
    <View style={styles.page}>
      <PageDecor />
      <View style={{ height: insets.top }} />
      <OfflineBanner />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: space.xxl }}
        ListHeaderComponent={
          <View>
            <PageHeader title={t('title')} />
            <View style={styles.toolbar}>
              <Text style={type.bodyMuted}>{unread > 0 ? t('unread', { n: unread }) : ''}</Text>
              {unread > 0 ? (
                <Pressable
                  onPress={() => markAll.mutate()}
                  disabled={!online || markAll.isPending}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={styles.markAll}>
                  <Ionicons name="checkmark-done-outline" size={18} color={colors.primary} />
                  <Text style={styles.markAllText}>{t('markAll')}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: gutter }}>
            <Pressable
              onPress={() => openNotification(item)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.item, !item.read && styles.itemUnread, pressed && { opacity: 0.8 }]}>
              <View style={[styles.icon, { backgroundColor: item.read ? colors.slateSoft : colors.primarySoft }]}>
                <Ionicons
                  name={item.kind === 'issue_created' ? 'clipboard-outline' : 'notifications-outline'}
                  size={22}
                  color={item.read ? colors.slate : colors.primary}
                />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[type.title, !item.read && { fontFamily: fonts.bold, color: colors.navy }]}>{item.title}</Text>
                {item.body ? <Text style={type.bodyMuted}>{item.body}</Text> : null}
                <Text style={type.small}>{f.relative(item.created_at)}</Text>
              </View>
              {!item.read ? <View style={styles.dot} /> : null}
            </Pressable>
          </View>
        )}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (notifications.hasNextPage && !notifications.isFetchingNextPage) notifications.fetchNextPage();
        }}
        refreshing={notifications.isRefetching && !notifications.isFetchingNextPage}
        onRefresh={() => {
          notifications.refetch();
          queryClient.invalidateQueries({ queryKey: ['notifications', 'unread'] });
        }}
        ListEmptyComponent={
          notifications.isLoading ? (
            <LoadingState />
          ) : notifications.isError && !notifications.data ? (
            <ErrorState message={errorMessage(notifications.error)} onRetry={() => notifications.refetch()} />
          ) : (
            <EmptyState icon="notifications-off-outline" title={t('empty')} description={t('emptyHint')} />
          )
        }
        ListFooterComponent={
          notifications.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: space.lg }} /> : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    marginBottom: space.md,
    minHeight: 24,
  },
  markAll: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  markAllText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  itemUnread: { backgroundColor: colors.primaryTint, borderColor: '#E0EFE6' },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary, marginTop: 6 },
});
