import { Ionicons } from '@expo/vector-icons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { BoilerPhoto, DocumentCard, IssueRow, openModel } from '@/components/domain';
import { Card, EmptyState, ErrorState, PageHeader, Screen, SearchBar, SectionHeader } from '@/components/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { catalogue } from '@/i18n/strings/catalogue';
import { api, errorMessage } from '@/lib/api';
import { outputRange } from '@/lib/format';
import { useOfflineLibrary } from '@/lib/offline';
import { colors, fonts, radius, space, type } from '@/theme';

export default function QuickSearchScreen() {
  const t = useT(catalogue);
  const online = useOnline();
  const params = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(params.q ?? '');
  const q = useDebounced(text.trim(), 250);
  const fromScan = Boolean(params.q) && text === params.q;

  const results = useQuery({
    queryKey: ['quick-search', q],
    queryFn: () => api.quickSearch(q, 6),
    enabled: q.length > 0 && online,
    placeholderData: keepPreviousData,
  });

  // Offline: search what is saved on the device.
  const saved = useOfflineLibrary();
  const savedMatches = useMemo(() => {
    const term = q.toLowerCase();
    if (!term) return [];
    return Object.values(saved)
      .map((s) => s.document)
      .filter(
        (d) =>
          d.title.toLowerCase().includes(term) ||
          d.original_filename.toLowerCase().includes(term) ||
          d.tags.some((tag) => tag.includes(term)) ||
          d.boiler_models.some(
            (m) => m.name.toLowerCase().includes(term) || m.model_number?.toLowerCase().includes(term),
          ),
      );
  }, [saved, q]);

  const models = online ? (results.data?.boiler_models ?? []) : [];
  const documents = online ? (results.data?.documents ?? []) : savedMatches;
  const issues = online ? (results.data?.issues ?? []) : [];
  const nothing = q && !results.isFetching && models.length + documents.length + issues.length === 0;

  return (
    <Screen header={<PageHeader title={t('searchHeader')} />}>
      <SearchBar
        value={text}
        onChangeText={setText}
        placeholder={t('searchPlaceholder')}
        autoFocus={!params.q}
        onScan={() => router.push('/scan')}
        onSubmit={() => q && router.push({ pathname: '/documents/browse', params: { q } })}
      />
      {fromScan ? (
        <View style={styles.scanned}>
          <Ionicons name="scan-outline" size={16} color={colors.primary} />
          <Text style={[type.small, { color: colors.primary }]}>{t('scanned')}</Text>
        </View>
      ) : null}

      {!q ? (
        <Card tint style={styles.hint}>
          <Ionicons name="bulb-outline" size={24} color={colors.primary} />
          <Text style={[type.bodyMuted, { flex: 1 }]}>{t('searchHint')}</Text>
        </Card>
      ) : results.isError && online && !results.data ? (
        <ErrorState message={errorMessage(results.error)} onRetry={() => results.refetch()} />
      ) : nothing ? (
        <EmptyState
          icon="search-outline"
          title={t('searchNothing', { q })}
          description={online ? t('searchNothingHint') : t('searchOfflineHint')}
        />
      ) : (
        <>
          {results.isFetching ? <ActivityIndicator color={colors.primary} /> : null}

          {models.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title={t('searchModels')} />
              {models.map((model) => (
                <Pressable
                  key={model.id}
                  onPress={() => openModel(model.id)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.modelRow, pressed && { opacity: 0.8 }]}>
                  <BoilerPhoto imageUrl={model.image_url} style={styles.modelPhoto} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={type.title}>{model.name}</Text>
                    <Text style={type.small} numberOfLines={1}>
                      {[model.model_number, model.fuel_type, outputRange(model.output_min_kw, model.output_max_kw)]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.navy} />
                </Pressable>
              ))}
            </View>
          ) : null}

          {documents.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title={online ? t('searchSectionDocuments') : t('searchSaved')} />
              {documents.map((document) => (
                <DocumentCard key={document.id} document={document} />
              ))}
              {online ? (
                <Pressable
                  onPress={() => router.push({ pathname: '/documents/browse', params: { q } })}
                  style={styles.seeAll}
                  accessibilityRole="link">
                  <Text style={styles.seeAllText}>{t('seeAll', { q })}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.primary} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {issues.length > 0 ? (
            <View style={styles.section}>
              <SectionHeader title={t('searchCases')} />
              <Card style={{ gap: space.md }}>
                {issues.map((issue) => (
                  <IssueRow key={issue.id} issue={issue} />
                ))}
              </Card>
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  scanned: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -space.sm },
  hint: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  section: { gap: space.sm },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modelPhoto: { width: 48, height: 60 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'center', paddingVertical: space.sm },
  seeAllText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
});
