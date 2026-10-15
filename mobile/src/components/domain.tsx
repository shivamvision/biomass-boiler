/** Domain building blocks shared across screens: documents, boilers, issues. */

import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Badge, brandImages, IconButton } from '@/components/ui';
import { useOnline } from '@/hooks/useOnline';
import { useT, type Translate } from '@/i18n';
import { common } from '@/i18n/strings/common';
import { api, apiImageSource, errorMessage } from '@/lib/api';
import { formatBytes, priorityTone, statusTone, useCategories, useFormat } from '@/lib/format';
import { saveForOffline, useSavedDocument } from '@/lib/offline';
import { colors, fonts, radius, space, type } from '@/theme';
import type { DocumentRecord, FavoriteIds, Issue } from '@/types';

/* ------------------------------------------------------------- Navigation */

export function openDocument(documentId: string, params: { issueId?: string } = {}) {
  router.push({ pathname: '/documents/[id]', params: { id: documentId, ...params } });
}

export function openModel(modelId: string) {
  router.push({ pathname: '/models/[id]', params: { id: modelId } });
}

export function openIssue(issueId: string) {
  router.push({ pathname: '/issues/[id]', params: { id: issueId } });
}

/** `draft` pre-fills the composer; `send` is asked automatically once. */
export function openConversation(conversationId: string, params: { draft?: string; send?: string } = {}) {
  router.push({ pathname: '/conversations/[id]', params: { id: conversationId, ...params } });
}

/* ----------------------------------------------------------------- Images */

/** Document cover (server thumbnail), or a category-coloured placeholder. */
export function DocumentThumb({
  document,
  width = 58,
  style,
}: {
  document: Pick<DocumentRecord, 'thumbnail_url' | 'category' | 'extension'>;
  width?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const height = Math.round(width * 1.3);
  const source = apiImageSource(document.thumbnail_url);
  const meta = useCategories().meta(document.category);
  return (
    <View style={[styles.thumb, { width, height }, style]}>
      {source ? (
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.thumbPlaceholder, { backgroundColor: meta.tone.bg }]}>
          <Ionicons name={meta.icon} size={width * 0.42} color={meta.tone.fg} />
          <Text style={[styles.thumbExt, { color: meta.tone.fg }]}>{document.extension.toUpperCase()}</Text>
        </View>
      )}
    </View>
  );
}

/** Boiler model photo, falling back to the generic HERZ boiler illustration. */
export function BoilerPhoto({
  imageUrl,
  style,
}: {
  imageUrl: string | null | undefined;
  style?: StyleProp<ViewStyle>;
}) {
  const source = apiImageSource(imageUrl) ?? brandImages.boiler;
  return (
    <View style={style}>
      <Image
        source={source}
        placeholder={brandImages.boiler}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        transition={150}
      />
    </View>
  );
}

/* -------------------------------------------------------------- Documents */

export function CategoryBadge({ category }: { category: DocumentRecord['category'] }) {
  const meta = useCategories().meta(category);
  return <Badge label={meta.label} tone={meta.tone} />;
}

function modelsLine(document: DocumentRecord, t: Translate<typeof common.en>) {
  const names = document.boiler_models.map((m) => m.name);
  if (names.length === 0) return t('forAllModels');
  return t(names.length === 1 ? 'forModel' : 'forModels', { models: names.join(', ') });
}

/**
 * The design's document row: cover, title, coloured category badge, models line,
 * file type and size, and a round download (save offline) button.
 */
export function DocumentCard({
  document,
  issueId,
  subtitle,
  showUpdated,
}: {
  document: DocumentRecord;
  issueId?: string;
  /** Replaces the "For models: …" line. */
  subtitle?: string;
  showUpdated?: boolean;
}) {
  const t = useT(common);
  const f = useFormat();
  const online = useOnline();
  const saved = useSavedDocument(document.id);
  const save = useMutation({
    mutationFn: () => saveForOffline(document.id),
    onError: (e) => Alert.alert(t('genericError'), errorMessage(e)),
  });

  return (
    <Pressable
      onPress={() => openDocument(document.id, issueId ? { issueId } : {})}
      accessibilityRole="button"
      style={({ pressed }) => [styles.docCard, pressed && { opacity: 0.8 }]}>
      <DocumentThumb document={document} />
      <View style={{ flex: 1, gap: 5 }}>
        <Text style={type.title} numberOfLines={2}>
          {document.title}
        </Text>
        <CategoryBadge category={document.category} />
        <Text style={type.small} numberOfLines={1}>
          {subtitle ?? modelsLine(document, t)}
        </Text>
        <Text style={type.small}>
          {document.extension.toUpperCase()} • {formatBytes(document.size_bytes)}
          {showUpdated ? ` • ${t('updated', { date: f.date(document.updated_at) })}` : ''}
        </Text>
      </View>
      <IconButton
        icon={saved ? 'checkmark' : 'arrow-down'}
        label={saved ? 'Saved offline' : 'Save offline'}
        loading={save.isPending}
        disabled={saved ? true : !online}
        onPress={() => save.mutate()}
      />
    </Pressable>
  );
}

/** Compact card for horizontal lists (Recently Viewed Manuals). */
export function DocumentMiniCard({ document, caption }: { document: DocumentRecord; caption?: string }) {
  return (
    <Pressable onPress={() => openDocument(document.id)} style={styles.miniCard} accessibilityRole="button">
      <DocumentThumb document={document} width={48} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[type.label, { fontSize: 13 }]} numberOfLines={2}>
          {document.title}
        </Text>
        <Text style={[type.small, { fontSize: 11 }]} numberOfLines={1}>
          {document.extension.toUpperCase()} • {formatBytes(document.size_bytes)}
        </Text>
        {caption ? (
          <Text style={[type.small, { fontSize: 11 }]} numberOfLines={1}>
            {caption}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/* ----------------------------------------------------------------- Issues */

export function IssueBadges({ issue }: { issue: Pick<Issue, 'status' | 'priority'> }) {
  const f = useFormat();
  return (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      <Badge label={f.status(issue.status)} tone={statusTone(issue.status)} />
      <Badge label={f.priority(issue.priority)} tone={priorityTone(issue.priority)} />
    </View>
  );
}

/** Row used by Recent Activity and the issue list. */
export function IssueRow({ issue }: { issue: Issue }) {
  const f = useFormat();
  const tone = statusTone(issue.status);
  return (
    <Pressable onPress={() => openIssue(issue.id)} style={styles.issueRow} accessibilityRole="button">
      <View style={[styles.issueIcon, { backgroundColor: colors.dangerSoft }]}>
        <Ionicons name="warning-outline" size={24} color={colors.danger} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.title} numberOfLines={1}>
          {issue.title}
        </Text>
        <Text style={type.small} numberOfLines={1}>
          #{issue.reference} • {f.relative(issue.created_at)}
        </Text>
      </View>
      <View style={[styles.statusPill, { backgroundColor: tone.bg }]}>
        <Text style={[styles.statusPillText, { color: tone.fg }]}>{f.status(issue.status)}</Text>
      </View>
    </Pressable>
  );
}

/* -------------------------------------------------------------- Favorites */

const FAVORITES_KEY = ['favorite-ids'];

export function useFavorites() {
  const queryClient = useQueryClient();
  const ids = useQuery({ queryKey: FAVORITES_KEY, queryFn: api.favoriteIds });

  const toggle = useMutation({
    mutationFn: ({ kind, id, favorite }: { kind: 'document' | 'model'; id: string; favorite: boolean }) =>
      kind === 'document' ? api.setDocumentFavorite(id, favorite) : api.setModelFavorite(id, favorite),
    onMutate: async ({ kind, id, favorite }) => {
      await queryClient.cancelQueries({ queryKey: FAVORITES_KEY });
      const previous = queryClient.getQueryData<FavoriteIds>(FAVORITES_KEY);
      const field = kind === 'document' ? 'document_ids' : 'boiler_model_ids';
      queryClient.setQueryData<FavoriteIds>(FAVORITES_KEY, (old) => {
        const base = old ?? { document_ids: [], boiler_model_ids: [] };
        const without = base[field].filter((x) => x !== id);
        return { ...base, [field]: favorite ? [id, ...without] : without };
      });
      return { previous };
    },
    onError: (e, _vars, context) => {
      queryClient.setQueryData(FAVORITES_KEY, context?.previous);
      Alert.alert('', errorMessage(e));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: FAVORITES_KEY });
      queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
  });

  return {
    isDocument: (id: string) => Boolean(ids.data?.document_ids.includes(id)),
    isModel: (id: string) => Boolean(ids.data?.boiler_model_ids.includes(id)),
    setDocument: (id: string, favorite: boolean) => toggle.mutate({ kind: 'document', id, favorite }),
    setModel: (id: string, favorite: boolean) => toggle.mutate({ kind: 'model', id, favorite }),
  };
}

/* ---------------------------------------------------------- Notifications */

export function useUnreadCount() {
  const online = useOnline();
  const unread = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: api.unreadCount,
    refetchInterval: online ? 60_000 : false,
  });
  return unread.data?.unread ?? 0;
}

const styles = StyleSheet.create({
  thumb: {
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: colors.field,
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  thumbExt: { fontFamily: fonts.bold, fontSize: 9 },
  docCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  miniCard: { width: 190, flexDirection: 'row', gap: space.sm, paddingRight: space.sm },
  issueRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  issueIcon: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  statusPill: { borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 },
  statusPillText: { fontFamily: fonts.semibold, fontSize: 13 },
});
