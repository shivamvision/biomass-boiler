import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { CategoryBadge, DocumentThumb, openModel, useFavorites } from '@/components/domain';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  HeaderIcon,
  LoadingState,
  PageHeader,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { catalogue } from '@/i18n/strings/catalogue';
import { api, apiImageSource, errorMessage } from '@/lib/api';
import { formatBytes, isImage, useCategories, useFormat } from '@/lib/format';
import { localFileFor, openExternally, removeOffline, saveForOffline, useSavedDocument } from '@/lib/offline';
import { colors, fonts, radius, space, type } from '@/theme';

const PREVIEW_COLLAPSED = 1200;

export default function DocumentScreen() {
  const t = useT(catalogue);
  const f = useFormat();
  const online = useOnline();
  const queryClient = useQueryClient();
  const favorites = useFavorites();
  const categories = useCategories();
  const { id, issueId } = useLocalSearchParams<{ id: string; issueId?: string }>();
  const saved = useSavedDocument(id);

  const documentQuery = useQuery({
    queryKey: ['document', id],
    queryFn: () => api.getDocument(id),
    // A saved manual opens instantly, and with no connection at all.
    placeholderData: saved?.document,
  });
  const document = documentQuery.data;

  const issue = useQuery({
    queryKey: ['issue', issueId],
    queryFn: () => api.getIssue(issueId!),
    enabled: Boolean(issueId),
  });

  // Record the view once per visit, once the document has actually loaded.
  const recorded = useRef(false);
  useEffect(() => {
    if (!document || recorded.current || !online) return;
    recorded.current = true;
    api
      .recordView(document.id)
      .then(() => queryClient.invalidateQueries({ queryKey: ['recently-viewed'] }))
      .catch(() => {});
  }, [document, online, queryClient]);

  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const attach = useMutation({
    mutationFn: () => api.linkIssueDocument(issueId!, id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['issue', issueId], updated);
      queryClient.invalidateQueries({ queryKey: ['issues'] });
    },
    onError: (e) => Alert.alert(t('couldNotAttach'), errorMessage(e)),
  });

  if (!document) {
    return (
      <Screen header={<PageHeader title={t('documentFallbackTitle')} />}>
        {documentQuery.isError ? (
          <ErrorState message={errorMessage(documentQuery.error)} onRetry={() => documentQuery.refetch()} />
        ) : (
          <LoadingState />
        )}
      </Screen>
    );
  }

  const image = isImage(document.extension);
  const favorite = favorites.isDocument(document.id);
  const attached = issue.data?.documents.some((d) => d.id === document.id);
  const imageSource = saved ? { uri: saved.fileUri } : apiImageSource(document.thumbnail_url);

  const open = async () => {
    setOpening(true);
    try {
      const file = await localFileFor(document);
      if (Platform.OS === 'ios' && !image) {
        router.push({ pathname: '/documents/viewer', params: { uri: file.uri, title: document.title } });
      } else {
        await openExternally(file, document.content_type);
      }
    } catch (e) {
      Alert.alert(t('couldNotOpen'), errorMessage(e));
    } finally {
      setOpening(false);
    }
  };

  const toggleOffline = async () => {
    if (saved) {
      Alert.alert(t('removeTitle'), t('removeBody'), [
        { text: f.t('cancel'), style: 'cancel' },
        { text: f.t('remove'), style: 'destructive', onPress: () => removeOffline(document.id) },
      ]);
      return;
    }
    setSaving(true);
    try {
      await saveForOffline(document.id);
    } catch (e) {
      Alert.alert(t('couldNotSave'), errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const preview = document.text_preview ?? '';
  const shownPreview = expanded ? preview : preview.slice(0, PREVIEW_COLLAPSED);

  return (
    <Screen
      refreshing={documentQuery.isRefetching}
      onRefresh={() => documentQuery.refetch()}
      header={
        <PageHeader
          title={categories.meta(document.category).label}
          right={
            <HeaderIcon
              icon={favorite ? 'heart' : 'heart-outline'}
              color={favorite ? colors.brandRed : colors.navy}
              label={t('favorites')}
              onPress={() => favorites.setDocument(document.id, !favorite)}
            />
          }
        />
      }>
      {image && imageSource ? (
        <Pressable onPress={open} accessibilityRole="imagebutton">
          <Image source={imageSource} style={styles.imagePreview} contentFit="contain" transition={150} />
        </Pressable>
      ) : null}

      <View style={styles.top}>
        {!image ? <DocumentThumb document={document} width={112} /> : null}
        <View style={{ flex: 1, gap: space.sm }}>
          <Text style={type.h1}>{document.title}</Text>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <CategoryBadge category={document.category} />
            {saved ? (
              <Badge label={t('savedOffline')} icon="checkmark-circle" tone={{ fg: colors.primary, bg: colors.primarySoft }} />
            ) : null}
          </View>
          <Text style={type.small}>
            {document.extension.toUpperCase()} • {formatBytes(document.size_bytes)}
            {document.page_count ? ` • ${t('pages', { n: document.page_count })}` : ''}
          </Text>
          <Text style={type.small}>
            {f.t('updated', { date: f.date(document.updated_at) })}
            {document.version > 1 ? ` • ${t('version', { n: document.version })}` : ''}
          </Text>
        </View>
      </View>

      {document.boiler_models.length > 0 ? (
        <View style={styles.wrap}>
          {document.boiler_models.map((model) => (
            <Pressable key={model.id} onPress={() => openModel(model.id)} style={styles.modelPill} accessibilityRole="link">
              <Ionicons name="flame-outline" size={15} color={colors.primary} />
              <Text style={styles.modelPillText}>{model.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text style={type.bodyMuted}>{f.t('forAllModels')}</Text>
      )}

      {issueId && issue.data ? (
        <Card tint>
          <Text style={type.h3}>{attached ? t('attached') : t('attachTitle', { reference: issue.data.reference })}</Text>
          <Text style={type.bodyMuted}>{attached ? t('attachedBody') : t('attachBody')}</Text>
          <Button
            title={attached ? t('attached') : t('attachButton')}
            icon={attached ? 'checkmark-circle' : 'attach'}
            variant={attached ? 'soft' : 'primary'}
            compact
            disabled={attached || !online}
            loading={attach.isPending}
            onPress={() => attach.mutate()}
          />
        </Card>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Button
          title={image ? t('openImage') : t('openDocument')}
          icon="open-outline"
          onPress={open}
          loading={opening}
          disabled={!saved && !online}
        />
        <Button
          title={saved ? t('removeFromDevice') : t('saveOffline')}
          icon={saved ? 'trash-outline' : 'cloud-download-outline'}
          variant={saved ? 'outline' : 'soft'}
          onPress={toggleOffline}
          loading={saving}
          disabled={!saved && !online}
        />
        {!issueId ? (
          <Button
            title={t('reportWithDocument')}
            icon="add-circle-outline"
            variant="ghost"
            onPress={() =>
              router.navigate({
                pathname: '/add-issue',
                params: document.boiler_models[0]
                  ? { documentId: document.id, modelId: document.boiler_models[0].id }
                  : { documentId: document.id },
              })
            }
          />
        ) : null}
      </View>

      {document.description ? (
        <Card>
          <Text style={type.body}>{document.description}</Text>
        </Card>
      ) : null}

      {document.tags.length > 0 ? (
        <View style={styles.wrap}>
          {document.tags.map((tag) => (
            <Badge key={tag} label={`#${tag}`} tone={{ fg: colors.slate, bg: colors.slateSoft }} />
          ))}
        </View>
      ) : null}

      {preview ? (
        <>
          <SectionHeader title={t('readInApp')} />
          <Card>
            <Text selectable style={[type.body, { fontSize: 14, lineHeight: 21 }]}>
              {shownPreview}
              {!expanded && preview.length > PREVIEW_COLLAPSED ? '…' : ''}
            </Text>
            {preview.length > PREVIEW_COLLAPSED ? (
              <Button
                title={expanded ? t('showLess') : t('showMore')}
                variant="ghost"
                compact
                onPress={() => setExpanded((value) => !value)}
              />
            ) : null}
            <Text style={type.small}>{t('previewNote')}</Text>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  imagePreview: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radius.lg,
    backgroundColor: colors.field,
    borderWidth: 1,
    borderColor: colors.border,
  },
  top: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  modelPillText: { fontFamily: fonts.medium, fontSize: 13, color: colors.navy },
});
