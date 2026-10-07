import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BoilerPhoto, DocumentCard, openModel, useFavorites } from '@/components/domain';
import { Chip, ChipRow, EmptyState, ErrorState, IconButton, LoadingState, PageHeader, Screen } from '@/components/ui';
import { useT } from '@/i18n';
import { favoritesStrings } from '@/i18n/strings/account';
import { api, errorMessage } from '@/lib/api';
import { outputRange } from '@/lib/format';
import { colors, radius, space, type } from '@/theme';
import type { BoilerModel } from '@/types';

type Segment = 'documents' | 'models';

export default function FavoritesScreen() {
  const t = useT(favoritesStrings);
  const [segment, setSegment] = useState<Segment>('documents');
  const favorites = useQuery({ queryKey: ['favorites'], queryFn: api.favorites });
  const toggles = useFavorites();

  // Hearts removed on this screen disappear at once, before the list refetches.
  const documents = (favorites.data?.documents ?? []).filter((d) => toggles.isDocument(d.id));
  const models = (favorites.data?.boiler_models ?? []).filter((m) => toggles.isModel(m.id));

  return (
    <Screen
      header={<PageHeader title={t('title')} />}
      refreshing={favorites.isRefetching}
      onRefresh={() => favorites.refetch()}>
      <ChipRow>
        <Chip
          label={`${t('documents')}${favorites.data ? ` · ${documents.length}` : ''}`}
          icon="document-text-outline"
          selected={segment === 'documents'}
          onPress={() => setSegment('documents')}
        />
        <Chip
          label={`${t('models')}${favorites.data ? ` · ${models.length}` : ''}`}
          icon="flame-outline"
          selected={segment === 'models'}
          onPress={() => setSegment('models')}
        />
      </ChipRow>

      {favorites.isLoading ? (
        <LoadingState />
      ) : !favorites.data ? (
        <ErrorState message={errorMessage(favorites.error)} onRetry={() => favorites.refetch()} />
      ) : segment === 'documents' ? (
        documents.length === 0 ? (
          <EmptyState icon="heart-outline" title={t('emptyDocs')} description={t('emptyDocsHint')} />
        ) : (
          <View style={{ gap: space.sm }}>
            {documents.map((document) => (
              <View key={document.id}>
                <DocumentCard document={document} />
                <Pressable
                  onPress={() => toggles.setDocument(document.id, false)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('remove')}
                  style={styles.heart}>
                  <Ionicons name="heart" size={20} color={colors.brandRed} />
                </Pressable>
              </View>
            ))}
          </View>
        )
      ) : models.length === 0 ? (
        <EmptyState icon="heart-outline" title={t('emptyModels')} description={t('emptyModelsHint')} />
      ) : (
        <View style={{ gap: space.sm }}>
          {models.map((model) => (
            <ModelRow key={model.id} model={model} onRemove={() => toggles.setModel(model.id, false)} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function ModelRow({ model, onRemove }: { model: BoilerModel; onRemove: () => void }) {
  const t = useT(favoritesStrings);
  const range = outputRange(model.output_min_kw, model.output_max_kw);
  return (
    <Pressable onPress={() => openModel(model.id)} accessibilityRole="button" style={({ pressed }) => [styles.model, pressed && { opacity: 0.8 }]}>
      <BoilerPhoto imageUrl={model.image_url} style={styles.photo} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={type.h3} numberOfLines={1}>
          {model.name}
        </Text>
        {model.description ? (
          <Text style={type.bodyMuted} numberOfLines={2}>
            {model.description}
          </Text>
        ) : null}
        <Text style={type.small}>
          {[range, model.fuel_type, t('documentsCount', { n: model.document_count })].filter(Boolean).join(' • ')}
        </Text>
      </View>
      <IconButton icon="heart" label={t('remove')} size={40} tone={{ fg: colors.brandRed, bg: colors.dangerSoft }} onPress={onRemove} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heart: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  model: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  photo: { width: 70, height: 90 },
});
