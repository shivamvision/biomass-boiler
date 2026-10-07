import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { DocumentCard } from '@/components/domain';
import { EmptyState, ErrorState, LoadingState, PageHeader, Screen } from '@/components/ui';
import { useT } from '@/i18n';
import { catalogue } from '@/i18n/strings/catalogue';
import { api, errorMessage } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { space } from '@/theme';

export default function RecentlyViewedScreen() {
  const t = useT(catalogue);
  const f = useFormat();
  const recent = useQuery({ queryKey: ['recently-viewed', 'all'], queryFn: () => api.recentlyViewed(50) });

  return (
    <Screen
      header={<PageHeader title={t('recentHeader')} />}
      refreshing={recent.isRefetching}
      onRefresh={() => recent.refetch()}>
      {recent.isLoading ? (
        <LoadingState />
      ) : recent.isError && !recent.data ? (
        <ErrorState message={errorMessage(recent.error)} onRetry={() => recent.refetch()} />
      ) : !recent.data?.length ? (
        <EmptyState icon="time-outline" title={t('recentEmpty')} description={t('recentEmptyHint')} />
      ) : (
        <View style={{ gap: space.sm }}>
          {recent.data.map((item) => (
            <DocumentCard
              key={item.document.id}
              document={item.document}
              subtitle={t('viewedWhen', { when: f.relative(item.viewed_at) })}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}
