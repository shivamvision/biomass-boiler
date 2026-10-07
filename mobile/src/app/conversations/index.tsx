import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RenameDialog } from '@/components/assist/RenameDialog';
import { openConversation } from '@/components/domain';
import {
  Button,
  EmptyState,
  ErrorState,
  HeaderIcon,
  LoadingState,
  OfflineBanner,
  PageDecor,
  PageHeader,
  SearchBar,
} from '@/components/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { useT } from '@/i18n';
import { conversationsStrings } from '@/i18n/strings/assist';
import { common } from '@/i18n/strings/common';
import { api, errorMessage } from '@/lib/api';
import { modelLabel, useFormat } from '@/lib/format';
import { colors, fonts, gutter, radius, space, type } from '@/theme';
import type { Conversation } from '@/types';

export default function ConversationsScreen() {
  const t = useT(conversationsStrings);
  const tc = useT(common);
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [renaming, setRenaming] = useState<Conversation | null>(null);
  const debounced = useDebounced(search.trim(), 300);

  const conversations = useInfiniteQuery({
    queryKey: ['conversations', 'list', debounced],
    queryFn: ({ pageParam }) => api.listConversations({ page: pageParam, page_size: 20, search: debounced || undefined }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });
  const items = conversations.data?.pages.flatMap((p) => p.items) ?? [];

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteConversation(id),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: ['conversation', id] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      queryClient.invalidateQueries({ queryKey: ['issue'] });
    },
    onError: (e) => Alert.alert(t('deleteError'), errorMessage(e)),
  });

  const showOptions = (conversation: Conversation) =>
    Alert.alert(conversation.title, undefined, [
      { text: t('rename'), onPress: () => setRenaming(conversation) },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('deleteTitle'), t('deleteBody', { title: conversation.title }), [
            { text: tc('cancel'), style: 'cancel' },
            { text: t('delete'), style: 'destructive', onPress: () => remove.mutate(conversation.id) },
          ]),
      },
      { text: tc('cancel'), style: 'cancel' },
    ]);

  return (
    <View style={styles.page}>
      <PageDecor dots={false} />
      <View style={{ height: insets.top }} />
      <OfflineBanner />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: space.xxl }}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        refreshing={conversations.isRefetching && !conversations.isFetchingNextPage}
        onRefresh={() => conversations.refetch()}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (conversations.hasNextPage && !conversations.isFetchingNextPage) conversations.fetchNextPage();
        }}
        ListHeaderComponent={
          <View>
            <PageHeader
              title={t('title')}
              right={<HeaderIcon icon="add-circle-outline" label={t('newConversation')} onPress={() => router.push('/assistant')} />}
            />
            <View style={styles.controls}>
              <SearchBar value={search} onChangeText={setSearch} placeholder={t('search')} />
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: gutter }}>
            <ConversationCard conversation={item} onLongPress={() => showOptions(item)} />
          </View>
        )}
        ListEmptyComponent={
          conversations.isLoading ? (
            <LoadingState />
          ) : conversations.isError ? (
            <ErrorState message={errorMessage(conversations.error)} onRetry={() => conversations.refetch()} />
          ) : (
            <EmptyState
              icon="sparkles-outline"
              title={debounced ? t('emptySearch') : t('emptyTitle')}
              description={t('emptyBody')}
              action={<Button title={t('newConversation')} icon="add" compact onPress={() => router.push('/assistant')} />}
            />
          )
        }
        ListFooterComponent={
          conversations.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: space.lg }} /> : null
        }
      />
      <RenameDialog conversation={renaming} onClose={() => setRenaming(null)} />
    </View>
  );
}

function ConversationCard({ conversation, onLongPress }: { conversation: Conversation; onLongPress: () => void }) {
  const t = useT(conversationsStrings);
  const f = useFormat();
  const context = conversation.issue?.reference ?? modelLabel(conversation.boiler_model);
  return (
    <Pressable
      onPress={() => openConversation(conversation.id)}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityHint={t('options')}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}>
      <View style={styles.icon}>
        <Ionicons name="chatbubbles-outline" size={24} color={colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.titleRow}>
          <Text style={[type.title, { flex: 1 }]} numberOfLines={1}>
            {conversation.title}
          </Text>
          <Text style={type.small}>{f.relative(conversation.last_message_at ?? conversation.created_at)}</Text>
        </View>
        <Text style={type.bodyMuted} numberOfLines={2}>
          {conversation.last_message_preview ?? t('noMessages')}
        </Text>
        <View style={styles.meta}>
          {context ? (
            <View style={styles.context}>
              <Text style={styles.contextText} numberOfLines={1}>
                {context}
              </Text>
            </View>
          ) : null}
          <Text style={type.small}>{t('messages', { n: conversation.message_count })}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  controls: { paddingHorizontal: gutter, marginBottom: space.lg },
  card: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  icon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 2 },
  context: { backgroundColor: colors.primarySoft, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, maxWidth: '60%' },
  contextText: { fontFamily: fonts.medium, fontSize: 12, color: colors.primary },
});
