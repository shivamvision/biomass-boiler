import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { BoilerPhoto, DocumentCard, openConversation, openDocument, useFavorites } from '@/components/domain';
import {
  Button,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  HeaderIcon,
  LoadingState,
  PageHeader,
  Screen,
  SearchBar,
} from '@/components/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { catalogue } from '@/i18n/strings/catalogue';
import { api, errorMessage } from '@/lib/api';
import { categoryMetaFrom, FEATURE_ICONS, outputRange, useFormat } from '@/lib/format';
import { colors, fonts, gutter, radius, space, type } from '@/theme';
import type { BoilerModelDetail, DocumentCategory } from '@/types';

type Tab = 'documentation' | 'specifications' | 'support';

export default function BoilerModelScreen() {
  const t = useT(catalogue);
  const f = useFormat();
  const { id } = useLocalSearchParams<{ id: string }>();
  const favorites = useFavorites();
  const [tab, setTab] = useState<Tab>('documentation');

  const model = useQuery({ queryKey: ['boiler-model', id], queryFn: () => api.getBoilerModel(id) });

  // Newest installation guide, else newest user manual, linked to this model.
  const quickStart = useQuery({
    queryKey: ['boiler-model', id, 'quick-start'],
    queryFn: async () => {
      for (const category of ['installation', 'user_manual'] as DocumentCategory[]) {
        const page = await api.listDocuments({
          boiler_model_id: id,
          category,
          sort: 'updated_at',
          order: 'desc',
          page_size: 1,
        });
        if (page.items[0]) return page.items[0];
      }
      return null;
    },
    enabled: Boolean(model.data),
  });

  if (model.isLoading) {
    return (
      <Screen header={<PageHeader title={t('modelFallbackTitle')} />}>
        <LoadingState />
      </Screen>
    );
  }
  if (!model.data) {
    return (
      <Screen header={<PageHeader title={t('modelFallbackTitle')} />}>
        <ErrorState message={errorMessage(model.error)} onRetry={() => model.refetch()} />
      </Screen>
    );
  }

  const m = model.data;
  const favorite = favorites.isModel(m.id);
  const range = outputRange(m.output_min_kw, m.output_max_kw);

  const share = () =>
    Share.share({
      message: [t('shareMessage', { name: m.name }), m.model_number, m.description].filter(Boolean).join('\n'),
    }).catch(() => {});

  return (
    <Screen
      refreshing={model.isRefetching}
      onRefresh={() => {
        model.refetch();
        quickStart.refetch();
      }}
      header={
        <PageHeader
          title={m.name}
          right={
            <>
              <HeaderIcon
                icon={favorite ? 'heart' : 'heart-outline'}
                color={favorite ? colors.brandRed : colors.navy}
                label={t('favorites')}
                onPress={() => favorites.setModel(m.id, !favorite)}
              />
              <HeaderIcon icon="share-social-outline" label="Share" onPress={share} />
            </>
          }
        />
      }>
      <View style={styles.top}>
        <BoilerPhoto imageUrl={m.image_url} style={styles.photo} />
        <View style={styles.summary}>
          <View style={styles.breadcrumb}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.push('/models'))} hitSlop={6}>
              <Text style={type.small}>{t('breadcrumbRoot')}</Text>
            </Pressable>
            <Ionicons name="chevron-forward" size={12} color={colors.muted} />
            <Text style={[type.small, { color: colors.primary }]} numberOfLines={1}>
              {m.category?.name || m.series || m.name}
            </Text>
          </View>
          <Text style={[type.h1, { fontSize: 22, lineHeight: 28 }]}>{m.name}</Text>
          {m.description ? (
            <Text style={[type.bodyMuted, { fontSize: 13, lineHeight: 18 }]} numberOfLines={4}>
              {m.description}
            </Text>
          ) : m.model_number ? (
            <Text style={type.bodyMuted}>{m.model_number}</Text>
          ) : null}
          <View style={styles.features}>
            {m.features.slice(0, 3).map((feature) => (
              <FeatureBadge key={feature} icon={FEATURE_ICONS[feature]} label={f.feature(feature)} />
            ))}
            {range ? <FeatureBadge icon="bar-chart-outline" label={`${range}\n${f.t('outputRange')}`} /> : null}
          </View>
        </View>
      </View>

      <View style={styles.actions}>
        <Button
          title={t('viewSpecifications')}
          icon="document-text-outline"
          variant="soft"
          compact
          style={{ flex: 1, minHeight: 50 }}
          onPress={() => setTab('specifications')}
        />
        <Button
          title={t('quickStartGuide')}
          icon="book-outline"
          compact
          style={{ flex: 1, minHeight: 50 }}
          loading={quickStart.isLoading}
          disabled={!quickStart.data}
          onPress={() => (quickStart.data ? openDocument(quickStart.data.id) : Alert.alert('', t('noQuickStart')))}
        />
      </View>

      <View style={styles.tabs}>
        {(
          [
            ['documentation', t('tabDocumentation')],
            ['specifications', t('tabSpecifications')],
            ['support', t('tabSupport')],
          ] as [Tab, string][]
        ).map(([value, label]) => (
          <Pressable
            key={value}
            onPress={() => setTab(value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
            style={[styles.tab, tab === value && styles.tabActive]}>
            <Text style={[styles.tabText, tab === value && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'documentation' && <DocumentationTab model={m} />}
      {tab === 'specifications' && <SpecificationsTab model={m} />}
      {tab === 'support' && <SupportTab model={m} />}
    </Screen>
  );
}

function FeatureBadge({ icon, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string }) {
  return (
    <View style={styles.feature}>
      <View style={styles.featureIcon}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <Text style={styles.featureLabel} numberOfLines={3}>
        {label}
      </Text>
    </View>
  );
}

function DocumentationTab({ model }: { model: BoilerModelDetail }) {
  const t = useT(catalogue);
  const f = useFormat();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<DocumentCategory | undefined>();
  const debounced = useDebounced(search.trim(), 300);

  // The detail endpoint already carries each shelf's label, icon and colour.
  const shelves = model.categories
    .filter((c) => c.count > 0)
    .map((c) => categoryMetaFrom(model.categories, c.value));
  const documents = useInfiniteQuery({
    queryKey: ['documents', 'model', model.id, { search: debounced, category }],
    queryFn: ({ pageParam }) =>
      api.listDocuments({
        page: pageParam,
        page_size: 20,
        boiler_model_id: model.id,
        include_general: true,
        category,
        search: debounced || undefined,
        sort: 'updated_at',
        order: 'desc',
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });
  const items = documents.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <View style={{ gap: space.md }}>
      <View style={styles.docHead}>
        <Text style={type.h2}>{t('documentation')}</Text>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={t('searchDocuments')}
          style={styles.docSearch}
        />
      </View>
      <ChipRow>
        <Chip label={f.t('category_all')} icon="document-text-outline" selected={!category} onPress={() => setCategory(undefined)} />
        {shelves.map((c) => (
          <Chip
            key={c.value}
            label={c.label}
            icon={c.icon}
            selected={category === c.value}
            onPress={() => setCategory(category === c.value ? undefined : c.value)}
          />
        ))}
      </ChipRow>

      {documents.isLoading ? (
        <LoadingState />
      ) : documents.isError && items.length === 0 ? (
        <ErrorState message={errorMessage(documents.error)} onRetry={() => documents.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon="document-text-outline" title={t('noDocuments')} description={t('noDocumentsHint')} />
      ) : (
        <View style={{ gap: space.sm }}>
          {items.map((document) => (
            <DocumentCard
              key={document.id}
              document={document}
              showUpdated
              subtitle={document.description ?? undefined}
            />
          ))}
          {documents.hasNextPage ? (
            <Button
              title={f.t('viewAll')}
              variant="ghost"
              compact
              loading={documents.isFetchingNextPage}
              onPress={() => documents.fetchNextPage()}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

function SpecificationsTab({ model }: { model: BoilerModelDetail }) {
  const t = useT(catalogue);
  const f = useFormat();
  const range = outputRange(model.output_min_kw, model.output_max_kw);
  const rows: { label: string; value: string }[] = [
    ...(model.model_number ? [{ label: t('specModelNumber'), value: model.model_number }] : []),
    ...(model.manufacturer ? [{ label: t('specManufacturer'), value: model.manufacturer }] : []),
    ...(model.category ? [{ label: t('specCategory'), value: model.category.name }] : []),
    ...(model.series ? [{ label: t('specSeries'), value: model.series }] : []),
    ...(model.fuel_type ? [{ label: t('specFuel'), value: model.fuel_type }] : []),
    ...(range ? [{ label: f.t('outputRange'), value: range }] : []),
    ...model.specifications,
  ];

  if (rows.length === 0 && model.features.length === 0) {
    return <EmptyState icon="list-outline" title={t('noSpecs')} description={t('noSpecsHint')} />;
  }

  return (
    <View style={{ gap: space.md }}>
      {rows.length > 0 && (
        <Card style={{ paddingVertical: space.xs, gap: 0 }}>
          {rows.map((row, index) => (
            <View key={`${row.label}-${index}`} style={[styles.specRow, index > 0 && styles.specDivider]}>
              <Text style={[type.bodyMuted, { flex: 1 }]}>{row.label}</Text>
              <Text style={[type.title, { flex: 1, textAlign: 'right' }]}>{row.value}</Text>
            </View>
          ))}
        </Card>
      )}
      {model.features.length > 0 && (
        <View style={styles.featureGrid}>
          {model.features.map((feature) => (
            <View key={feature} style={styles.featureRow}>
              <View style={styles.featureIcon}>
                <Ionicons name={FEATURE_ICONS[feature]} size={20} color={colors.primary} />
              </View>
              <Text style={type.title}>{f.feature(feature)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function SupportTab({ model }: { model: BoilerModelDetail }) {
  const t = useT(catalogue);
  const online = useOnline();
  const ask = useMutation({
    mutationFn: () => api.createConversation({ boiler_model_id: model.id }),
    onSuccess: (conversation) => openConversation(conversation.id),
    onError: (e) => Alert.alert(t('couldNotStart'), errorMessage(e)),
  });

  return (
    <View style={{ gap: space.md }}>
      <Card tint style={styles.issuesCard}>
        <Ionicons
          name={model.open_issue_count > 0 ? 'alert-circle-outline' : 'checkmark-circle-outline'}
          size={28}
          color={model.open_issue_count > 0 ? colors.warning : colors.primary}
        />
        <Text style={[type.title, { flex: 1 }]}>
          {model.open_issue_count > 0 ? t('openIssues', { n: model.open_issue_count }) : t('noOpenIssues')}
        </Text>
      </Card>
      <Text style={type.bodyMuted}>{t('supportIntro')}</Text>
      <Button
        title={t('startDiagnose')}
        icon="pulse-outline"
        onPress={() => router.navigate({ pathname: '/diagnose', params: { modelId: model.id } })}
      />
      <Button
        title={t('reportIssue')}
        icon="add-circle-outline"
        variant="soft"
        onPress={() => router.navigate({ pathname: '/add-issue', params: { modelId: model.id } })}
      />
      <Button
        title={t('askAi')}
        icon="sparkles-outline"
        variant="outline"
        loading={ask.isPending}
        disabled={!online}
        onPress={() => ask.mutate()}
      />
      <Button title={t('helpSupport')} icon="help-circle-outline" variant="ghost" onPress={() => router.push('/support')} />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  photo: { width: '42%', aspectRatio: 0.72, marginLeft: -space.xs },
  summary: { flex: 1, gap: space.sm, paddingTop: space.sm },
  breadcrumb: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  features: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  feature: { width: 64, alignItems: 'center', gap: 4 },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureLabel: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 13, color: colors.navy, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: space.md },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginHorizontal: -gutter,
    paddingHorizontal: gutter,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: space.md, borderBottomWidth: 3, borderBottomColor: 'transparent', marginBottom: -1 },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { fontFamily: fonts.medium, fontSize: 15, color: colors.muted },
  tabTextActive: { color: colors.primary, fontFamily: fonts.semibold },
  docHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  docSearch: { flex: 1, minHeight: 46, borderRadius: radius.md, paddingHorizontal: space.md },
  specRow: { flexDirection: 'row', gap: space.md, paddingVertical: space.md },
  specDivider: { borderTopWidth: 1, borderTopColor: colors.divider },
  featureGrid: { gap: space.sm },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  issuesCard: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
