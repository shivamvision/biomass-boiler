import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IssueBadges, IssueRow } from '@/components/domain';
import {
  Button,
  Card,
  Chip,
  ChipRow,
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
import { issuesStrings } from '@/i18n/strings/assist';
import { api, errorMessage } from '@/lib/api';
import { colors, gutter, space, type } from '@/theme';
import type { IssueStatus } from '@/types';

const FILTERS: { key: 'active' | 'resolved' | 'all'; statuses: IssueStatus[] | undefined }[] = [
  { key: 'active', statuses: ['open', 'in_progress'] },
  { key: 'resolved', statuses: ['resolved', 'closed'] },
  { key: 'all', statuses: undefined },
];

export default function MyIssuesScreen() {
  const t = useT(issuesStrings);
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState(0);
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search.trim(), 300);
  const statuses = FILTERS[filter].statuses;

  const issues = useInfiniteQuery({
    queryKey: ['issues', 'list', { statuses, search: debounced }],
    queryFn: ({ pageParam }) =>
      api.listIssues({ page: pageParam, page_size: 20, status: statuses, search: debounced || undefined }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });
  const items = issues.data?.pages.flatMap((p) => p.items) ?? [];
  const total = issues.data?.pages[0]?.total;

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
        refreshing={issues.isRefetching && !issues.isFetchingNextPage}
        onRefresh={() => issues.refetch()}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (issues.hasNextPage && !issues.isFetchingNextPage) issues.fetchNextPage();
        }}
        ListHeaderComponent={
          <View>
            <PageHeader
              title={t('title')}
              right={<HeaderIcon icon="add-circle-outline" label={t('addIssue')} onPress={() => router.navigate('/add-issue')} />}
            />
            <View style={styles.controls}>
              <SearchBar value={search} onChangeText={setSearch} placeholder={t('search')} />
              <ChipRow>
                {FILTERS.map((f, i) => (
                  <Chip key={f.key} label={t(f.key)} selected={filter === i} onPress={() => setFilter(i)} />
                ))}
              </ChipRow>
              {total !== undefined ? <Text style={type.small}>{t('count', { n: total })}</Text> : null}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: gutter }}>
            <Card style={{ gap: space.sm, padding: space.md }}>
              <IssueRow issue={item} />
              <View style={{ paddingLeft: 60 }}>
                <IssueBadges issue={item} />
              </View>
            </Card>
          </View>
        )}
        ListEmptyComponent={
          issues.isLoading ? (
            <LoadingState />
          ) : issues.isError ? (
            <ErrorState message={errorMessage(issues.error)} onRetry={() => issues.refetch()} />
          ) : (
            <EmptyState
              icon="checkmark-done-outline"
              title={debounced ? t('emptySearch') : t('emptyTitle')}
              description={t('emptyBody')}
              action={
                <Button
                  title={t('addIssue')}
                  icon="add-circle-outline"
                  compact
                  onPress={() => router.navigate('/add-issue')}
                />
              }
            />
          )
        }
        ListFooterComponent={
          issues.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: space.lg }} /> : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  controls: { paddingHorizontal: gutter, gap: space.lg, marginBottom: space.lg },
});
