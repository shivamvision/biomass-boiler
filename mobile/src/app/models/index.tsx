import { Ionicons } from '@expo/vector-icons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { fuelMeta } from '@/components/catalogue/fuel';
import { BoilerPhoto, openModel } from '@/components/domain';
import {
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
  brandImages,
} from '@/components/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { useT } from '@/i18n';
import { catalogue } from '@/i18n/strings/catalogue';
import { api, errorMessage } from '@/lib/api';
import { iconFor } from '@/lib/format';
import { colors, gutter, radius, shadow, space, type } from '@/theme';
import type { BoilerModel } from '@/types';

type Sort = 'name' | 'newest';
const PAGE_SIZE = 20;

export default function BoilerModelsScreen() {
  const t = useT(catalogue);
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [fuel, setFuel] = useState<string | undefined>();
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [sort, setSort] = useState<Sort>('name');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const debounced = useDebounced(search.trim(), 300);

  const fuelTypes = useQuery({ queryKey: ['fuel-types'], queryFn: api.fuelTypes });
  // Categories are the admin's own grouping (Pellet / Wood Chip / Log Wood ...).
  const categories = useQuery({
    queryKey: ['boiler-categories'],
    queryFn: api.boilerCategories,
    staleTime: 24 * 60 * 60_000,
  });
  const models = useInfiniteQuery({
    queryKey: ['boiler-models', 'browse', { search: debounced, fuel, categoryId, sort }],
    queryFn: ({ pageParam }) =>
      api.listBoilerModels({
        page: pageParam,
        page_size: PAGE_SIZE,
        search: debounced || undefined,
        fuel_type: fuel,
        category_id: categoryId,
        ...(sort === 'newest' ? { sort: 'created_at' as const, order: 'desc' as const } : { sort: 'name' as const, order: 'asc' as const }),
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
  });

  const items = models.data?.pages.flatMap((p) => p.items) ?? [];

  const header = (
    <View>
      <PageHeader
        title={t('modelsHeader')}
        right={<HeaderIcon icon="bookmark-outline" label={t('favorites')} onPress={() => router.push('/favorites')} />}
      />
      <Image source={brandImages.logo} style={styles.logo} contentFit="contain" />
      <Hero lead={t('modelsLead')} accent={t('modelsAccent')} accentOnNewLine={false} description={t('modelsDescription')} />
      <View style={styles.controls}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={t('modelsSearch')}
          onFilter={() => setFiltersOpen(true)}
          filterLabel={t('filters')}
        />
        <ChipRow>
          <Chip
            label={t('allModels')}
            icon="grid-outline"
            selected={!categoryId}
            onPress={() => setCategoryId(undefined)}
          />
          {(categories.data ?? []).map((category) => (
            <Chip
              key={category.id}
              label={category.name}
              icon={iconFor(category.icon, 'flame-outline')}
              selected={categoryId === category.id}
              onPress={() => setCategoryId(categoryId === category.id ? undefined : category.id)}
            />
          ))}
        </ChipRow>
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
        numColumns={2}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        columnWrapperStyle={{ gap: space.md, paddingHorizontal: gutter }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xxl }}
        renderItem={({ item }) => <ModelCard model={item} />}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (models.hasNextPage && !models.isFetchingNextPage) models.fetchNextPage();
        }}
        refreshing={models.isRefetching && !models.isFetchingNextPage}
        onRefresh={() => {
          models.refetch();
          fuelTypes.refetch();
          categories.refetch();
        }}
        ListEmptyComponent={
          models.isLoading ? (
            <LoadingState />
          ) : models.isError ? (
            <ErrorState message={errorMessage(models.error)} onRetry={() => models.refetch()} />
          ) : (
            <EmptyState
              icon="flame-outline"
              title={t('noModels')}
              description={debounced || fuel || categoryId ? t('noModelsSearch') : t('noModelsYet')}
            />
          )
        }
        ListFooterComponent={
          models.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: space.lg }} /> : null
        }
      />

      <Modal visible={filtersOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setFiltersOpen(false)}>
        <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
          <View style={styles.sheetHeader}>
            <Text style={type.h2}>{t('filters')}</Text>
            <Pressable onPress={() => setFiltersOpen(false)} hitSlop={12} accessibilityLabel={t('close')}>
              <Ionicons name="close" size={26} color={colors.navy} />
            </Pressable>
          </View>
          <View style={{ flex: 1, gap: space.xl }}>
            <View style={{ gap: space.sm }}>
              <Text style={type.label}>{t('fuelType')}</Text>
              <View style={styles.wrap}>
                <Chip label={t('allFuels')} selected={!fuel} onPress={() => setFuel(undefined)} />
                {(fuelTypes.data ?? []).map((value) => (
                  <Chip key={value} label={value} icon={fuelMeta(value, t).icon} selected={fuel === value} onPress={() => setFuel(value)} />
                ))}
              </View>
            </View>
            <View style={{ gap: space.sm }}>
              <Text style={type.label}>{t('sortBy')}</Text>
              <View style={styles.wrap}>
                <Chip label={t('sortName')} selected={sort === 'name'} onPress={() => setSort('name')} />
                <Chip label={t('sortNewest')} selected={sort === 'newest'} onPress={() => setSort('newest')} />
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button
              title={t('reset')}
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => {
                setFuel(undefined);
                setCategoryId(undefined);
                setSort('name');
              }}
            />
            <Button title={t('showModels')} style={{ flex: 2 }} onPress={() => setFiltersOpen(false)} />
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function ModelCard({ model }: { model: BoilerModel }) {
  return (
    <Pressable
      onPress={() => openModel(model.id)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}>
      <BoilerPhoto imageUrl={model.image_url} style={styles.photo} />
      <View style={styles.cardFooter}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.h3} numberOfLines={1}>
            {model.name}
          </Text>
          {model.description || model.model_number ? (
            <Text style={[type.bodyMuted, { fontSize: 13, lineHeight: 18 }]} numberOfLines={2}>
              {model.description || model.model_number}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.navy} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  logo: { width: 150, height: 75, marginLeft: gutter, marginTop: -space.xs },
  controls: { paddingHorizontal: gutter, gap: space.lg, marginBottom: space.lg },
  card: {
    flex: 1,
    maxWidth: '50%',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    ...shadow,
  },
  photo: { width: '100%', aspectRatio: 0.95 },
  cardFooter: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs, marginTop: space.sm },
  sheet: { flex: 1, backgroundColor: colors.background, padding: gutter, gap: space.lg },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
