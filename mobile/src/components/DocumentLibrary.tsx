import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoilerModelPicker } from '@/components/BoilerModelPicker';
import { DocumentCard } from '@/components/domain';
import {
  Badge,
  Button,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  HeaderIcon,
  Hero,
  LoadingState,
  OfflineBanner,
  PageDecor,
  PageHeader,
  SearchBar,
  SectionHeader,
  brandImages,
} from '@/components/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { useOnline } from '@/hooks/useOnline';
import { defineStrings, useT } from '@/i18n';
import { api, errorMessage, type DocumentQuery } from '@/lib/api';
import { modelLabel, useCategories, useFormat } from '@/lib/format';
import { useOfflineLibrary } from '@/lib/offline';
import { colors, gutter, space, type } from '@/theme';
import type { BoilerModelBrief, DocumentCategory } from '@/types';

const strings = defineStrings({
  en: {
    header: 'Browse Documentation',
    lead: 'Technical',
    accent: 'Documentation',
    description: 'Access manuals, guides, diagrams and technical documents for all HERZ boiler models.',
    search: 'Search manuals, documents, error codes...',
    popular: 'Popular Documents',
    results: '{n} documents',
    filters: 'Filters',
    sortBy: 'Sort by',
    sortPopular: 'Most popular',
    sortUpdated: 'Recently updated',
    sortTitle: 'Title A–Z',
    apply: 'Show documents',
    reset: 'Reset',
    model: 'Model: {model}',
    diagnosing: 'Diagnosing {reference}',
    diagnosingHint: 'Open a document, then attach it to the case if it helps.',
    savedOnly: 'Offline — showing documents saved on this device',
    none: 'No documents found',
    noneHint: 'Try another category or search term.',
    noneSaved: 'Nothing saved matches. Reconnect to browse the full library.',
    favorites: 'Favorites',
  },
  it: {
    header: 'Documentazione',
    lead: 'Documentazione',
    accent: 'Tecnica',
    description: 'Manuali, guide, schemi e documenti tecnici per tutti i modelli di caldaie HERZ.',
    search: 'Cerca manuali, documenti, codici errore...',
    popular: 'Documenti più consultati',
    results: '{n} documenti',
    filters: 'Filtri',
    sortBy: 'Ordina per',
    sortPopular: 'Più consultati',
    sortUpdated: 'Aggiornati di recente',
    sortTitle: 'Titolo A–Z',
    apply: 'Mostra documenti',
    reset: 'Reimposta',
    model: 'Modello: {model}',
    diagnosing: 'Diagnosi {reference}',
    diagnosingHint: 'Apri un documento e allegalo al caso se è utile.',
    savedOnly: 'Offline — documenti salvati sul dispositivo',
    none: 'Nessun documento trovato',
    noneHint: 'Prova un’altra categoria o ricerca.',
    noneSaved: 'Nessun documento salvato corrisponde. Riconnettiti per la libreria completa.',
    favorites: 'Preferiti',
  },
});

type Sort = NonNullable<DocumentQuery['sort']>;
const PAGE_SIZE = 20;

export interface LibraryParams {
  q?: string;
  category?: DocumentCategory;
  boilerModelId?: string;
  issueId?: string;
}

/** Browse Documentation (design frame 5). Used by the tab and by pushed, pre-filtered pages. */
export function DocumentLibrary({ initial = {}, isTab }: { initial?: LibraryParams; isTab?: boolean }) {
  const t = useT(strings);
  const f = useFormat();
  const online = useOnline();
  const insets = useSafeAreaInsets();

  const [search, setSearch] = useState(initial.q ?? '');
  const [category, setCategory] = useState<DocumentCategory | undefined>(initial.category);
  // undefined = still using the model the page was opened with; null = cleared.
  const [modelOverride, setModelOverride] = useState<BoilerModelBrief | null | undefined>(undefined);
  const [sort, setSort] = useState<Sort>('popular');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const debounced = useDebounced(search.trim(), 300);
  const categories = useCategories();

  const initialModel = useQuery({
    queryKey: ['boiler-model', initial.boilerModelId],
    queryFn: () => api.getBoilerModel(initial.boilerModelId!),
    enabled: Boolean(initial.boilerModelId) && modelOverride === undefined,
  });
  const model: BoilerModelBrief | null =
    modelOverride === undefined ? toBrief(initialModel.data) : modelOverride;
  const modelId = modelOverride === undefined ? initial.boilerModelId : modelOverride?.id;

  const issue = useQuery({
    queryKey: ['issue', initial.issueId],
    queryFn: () => api.getIssue(initial.issueId!),
    enabled: Boolean(initial.issueId),
  });

  const documents = useInfiniteQuery({
    queryKey: ['documents', { search: debounced, category, modelId, sort }],
    queryFn: ({ pageParam }) =>
      api.listDocuments({
        page: pageParam,
        page_size: PAGE_SIZE,
        search: debounced || undefined,
        category,
        boiler_model_id: modelId,
        // A model's own manuals plus general documents for every model.
        include_general: Boolean(modelId),
        sort,
        order: sort === 'title' ? 'asc' : 'desc',
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });

  // With no connection and nothing cached, search what is saved on the device.
  const saved = useOfflineLibrary();
  const savedMatches = useMemo(() => {
    const term = debounced.toLowerCase();
    return Object.values(saved)
      .map((s) => s.document)
      .filter((d) => !category || d.category === category)
      .filter((d) => !modelId || d.boiler_models.length === 0 || d.boiler_models.some((m) => m.id === modelId))
      .filter((d) => !term || d.title.toLowerCase().includes(term) || d.original_filename.toLowerCase().includes(term));
  }, [saved, debounced, category, modelId]);

  const useSaved = !online && !documents.data;
  const items = useSaved ? savedMatches : (documents.data?.pages.flatMap((p) => p.items) ?? []);
  const total = documents.data?.pages[0]?.total;
  const filtered = Boolean(debounced || category || modelId);
  const modelName = modelLabel(model);

  const header = (
    <View>
      <PageHeader
        title={t('header')}
        hideBack={isTab}
        right={<HeaderIcon icon="bookmark-outline" label={t('favorites')} onPress={() => router.push('/favorites')} />}
      />
      <Image source={brandImages.logo} style={styles.logo} contentFit="contain" />
      <Hero lead={t('lead')} accent={t('accent')} description={t('description')} />
      <View style={styles.controls}>
        {issue.data && (
          <View style={styles.context}>
            <Text style={[type.label, { color: colors.primary }]}>{t('diagnosing', { reference: issue.data.reference })}</Text>
            <Text style={type.small}>{t('diagnosingHint')}</Text>
          </View>
        )}
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={t('search')}
          onFilter={() => setFiltersOpen(true)}
          filterLabel={f.t('filter')}
        />
        <ChipRow>
          <Chip label={f.t('category_all')} icon="document-text-outline" selected={!category} onPress={() => setCategory(undefined)} />
          {categories.list
            .filter((c) => c.value !== 'other')
            .map((c) => (
              <Chip
                key={c.value}
                label={c.label}
                icon={c.icon}
                selected={category === c.value}
                onPress={() => setCategory(category === c.value ? undefined : c.value)}
              />
            ))}
        </ChipRow>
        {modelName ? (
          <Pressable onPress={() => setFiltersOpen(true)} style={{ alignSelf: 'flex-start' }}>
            <Badge label={t('model', { model: modelName })} tone={{ fg: colors.primary, bg: colors.primarySoft }} icon="flame-outline" />
          </Pressable>
        ) : null}
        <SectionHeader
          title={useSaved ? t('savedOnly') : filtered && total !== undefined ? t('results', { n: total }) : t('popular')}
        />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PageDecor />
      <View style={{ height: insets.top }} />
      <OfflineBanner />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: space.xxl }}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: gutter }}>
            <DocumentCard document={item} issueId={initial.issueId} />
          </View>
        )}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (!useSaved && documents.hasNextPage && !documents.isFetchingNextPage) documents.fetchNextPage();
        }}
        refreshing={documents.isRefetching && !documents.isFetchingNextPage}
        onRefresh={() => documents.refetch()}
        ListEmptyComponent={
          documents.isLoading && !useSaved ? (
            <LoadingState />
          ) : documents.isError && !useSaved ? (
            <ErrorState message={errorMessage(documents.error)} onRetry={() => documents.refetch()} />
          ) : (
            <EmptyState icon="document-text-outline" title={t('none')} description={useSaved ? t('noneSaved') : t('noneHint')} />
          )
        }
        ListFooterComponent={documents.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: space.lg }} /> : null}
      />

      <Modal visible={filtersOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setFiltersOpen(false)}>
        <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
          <View style={styles.sheetHeader}>
            <Text style={type.h2}>{t('filters')}</Text>
            <Pressable onPress={() => setFiltersOpen(false)} hitSlop={12}>
              <Ionicons name="close" size={26} color={colors.navy} />
            </Pressable>
          </View>
          <View style={{ gap: space.xl, flex: 1 }}>
            <BoilerModelPicker value={model} onChange={({ model: picked }) => setModelOverride(picked)} showMyBoilers={false} />
            <View style={{ gap: space.sm }}>
              <Text style={type.label}>{t('sortBy')}</Text>
              <View style={styles.sortRow}>
                {(
                  [
                    ['popular', t('sortPopular')],
                    ['updated_at', t('sortUpdated')],
                    ['title', t('sortTitle')],
                  ] as [Sort, string][]
                ).map(([value, label]) => (
                  <Chip key={value} label={label} selected={sort === value} onPress={() => setSort(value)} />
                ))}
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button
              title={t('reset')}
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => {
                setModelOverride(null);
                setSort('popular');
                setCategory(undefined);
              }}
            />
            <Button title={t('apply')} style={{ flex: 2 }} onPress={() => setFiltersOpen(false)} />
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function toBrief(model: { id: string; name: string; model_number: string | null } | undefined) {
  return model ? { id: model.id, name: model.name, model_number: model.model_number } : null;
}

const styles = StyleSheet.create({
  logo: { width: 150, height: 75, marginLeft: gutter, marginTop: -space.xs },
  controls: { paddingHorizontal: gutter, gap: space.lg, marginBottom: space.md },
  context: { backgroundColor: colors.primarySoft, borderRadius: 12, padding: space.md, gap: 2 },
  sheet: { flex: 1, backgroundColor: colors.background, padding: gutter, gap: space.lg },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
