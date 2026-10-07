import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Composer } from '@/components/assist/Composer';
import { RenameDialog } from '@/components/assist/RenameDialog';
import { IssueBadges, openDocument, openIssue } from '@/components/domain';
import { Markdown } from '@/components/Markdown';
import {
  Button,
  EmptyState,
  ErrorState,
  HeaderIcon,
  LoadingState,
  MenuRow,
  OfflineBanner,
  PageDecor,
  PageHeader,
  brandImages,
} from '@/components/ui';
import { useT } from '@/i18n';
import { chatStrings, conversationsStrings } from '@/i18n/strings/assist';
import { common } from '@/i18n/strings/common';
import { api, errorMessage } from '@/lib/api';
import { modelLabel, useFormat } from '@/lib/format';
import { colors, fonts, gutter, radius, space, type } from '@/theme';
import type { ChatMessage, ConversationDetail, SearchHit } from '@/types';

const SUGGESTIONS = ['s1', 's2', 's3'] as const;

export default function ChatScreen() {
  const t = useT(chatStrings);
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { id, draft, send: sendParam } = useLocalSearchParams<{ id: string; draft?: string; send?: string }>();
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const conversation = useQuery({ queryKey: ['conversation', id], queryFn: () => api.getConversation(id) });

  const [input, setInput] = useState(draft ?? '');
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ question: string; message: string } | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const send = useMutation({
    mutationFn: (question: string) => api.sendMessage(id, question),
    onMutate: (question) => {
      setPending(question);
      setFailed(null);
      setInput('');
    },
    onSuccess: (exchange) => {
      queryClient.setQueryData<ConversationDetail>(['conversation', id], (old) =>
        old
          ? {
              ...old,
              messages: [...old.messages, exchange.user_message, exchange.assistant_message],
              message_count: old.message_count + 2,
              last_message_at: exchange.assistant_message.created_at,
            }
          : old,
      );
      // The server names a new conversation after its first question.
      queryClient.invalidateQueries({ queryKey: ['conversation', id] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (error, question) => {
      // Nothing is saved server-side on failure: give the question back for a retry.
      setFailed({ question, message: errorMessage(error) });
      setInput((current) => current || question);
    },
    onSettled: () => setPending(null),
  });

  // `send` (from the AI home) is asked exactly once, when the empty thread loads.
  const autoSent = useRef(false);
  useEffect(() => {
    if (!sendParam || autoSent.current || !conversation.data) return;
    autoSent.current = true;
    if (conversation.data.messages.length === 0) send.mutate(sendParam);
    router.setParams({ send: undefined });
  }, [sendParam, conversation.data, send]);

  const messages = conversation.data?.messages ?? [];
  useEffect(() => {
    const timer = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(timer);
  }, [messages.length, pending, failed]);

  const submit = (text = input) => {
    const question = text.trim();
    if (question && !send.isPending) send.mutate(question);
  };

  if (!conversation.data) {
    return (
      <View style={[styles.page, { paddingTop: insets.top }]}>
        <PageHeader title="" />
        {conversation.isError ? (
          <ErrorState message={errorMessage(conversation.error)} onRetry={() => conversation.refetch()} />
        ) : (
          <LoadingState />
        )}
      </View>
    );
  }
  const data = conversation.data;
  const context = [data.issue ? `${data.issue.reference} · ${data.issue.title}` : null, modelLabel(data.boiler_model)]
    .filter(Boolean)
    .join('  |  ');

  return (
    <View style={styles.page}>
      <PageDecor dots={false} />
      <View style={{ height: insets.top }} />
      <PageHeader
        title={data.title}
        right={<HeaderIcon icon="ellipsis-horizontal-circle-outline" label={t('more')} onPress={() => setOptionsOpen(true)} />}
      />
      <OfflineBanner />
      {context ? (
        <Pressable
          disabled={!data.issue}
          onPress={() => data.issue && openIssue(data.issue.id)}
          style={styles.context}
          accessibilityRole={data.issue ? 'link' : undefined}>
          <Ionicons name={data.issue ? 'clipboard-outline' : 'flame-outline'} size={16} color={colors.primary} />
          <Text numberOfLines={1} style={[type.small, { flex: 1, color: colors.text }]}>
            {context}
          </Text>
          {data.issue ? <Ionicons name="chevron-forward" size={14} color={colors.muted} /> : null}
        </Pressable>
      ) : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          renderItem={({ item }) => <Bubble message={item} />}
          ListEmptyComponent={
            pending ? null : (
              <View style={{ gap: space.md }}>
                <EmptyState icon="sparkles-outline" title={t('emptyTitle')} description={t('emptyBody')} />
                {!draft &&
                  SUGGESTIONS.map((key) => (
                    <Pressable key={key} onPress={() => setInput(t(key))} style={styles.suggestion} accessibilityRole="button">
                      <Text style={[type.body, { flex: 1, fontSize: 14 }]}>{t(key)}</Text>
                      <Ionicons name="chevron-forward" size={18} color={colors.navy} />
                    </Pressable>
                  ))}
              </View>
            )
          }
          ListFooterComponent={
            <View style={{ gap: space.md }}>
              {pending ? (
                <>
                  <Bubble
                    message={{
                      id: 'pending',
                      role: 'user',
                      content: pending,
                      sources: [],
                      provider: null,
                      model: null,
                      created_at: new Date().toISOString(),
                    }}
                  />
                  <View style={styles.assistantRow}>
                    <BotAvatar />
                    <View style={[styles.assistantBubble, styles.thinking]}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={type.bodyMuted}>{t('thinking')}</Text>
                    </View>
                  </View>
                </>
              ) : null}
              {failed && !pending ? (
                <View style={styles.failed}>
                  <Ionicons name="alert-circle" size={20} color={colors.danger} />
                  <Text style={[type.small, { flex: 1, color: colors.danger }]}>{failed.message}</Text>
                  <Button title={t('retry')} compact variant="outline" onPress={() => submit(failed.question)} />
                </View>
              ) : null}
            </View>
          }
        />
        <Composer value={input} onChangeText={setInput} onSend={() => submit()} busy={send.isPending} />
      </KeyboardAvoidingView>

      <OptionsSheet
        visible={optionsOpen}
        conversation={data}
        onClose={() => setOptionsOpen(false)}
        onRename={() => {
          setOptionsOpen(false);
          setRenaming(true);
        }}
      />
      <RenameDialog conversation={renaming ? data : null} onClose={() => setRenaming(false)} />
    </View>
  );
}

function BotAvatar() {
  return (
    <View style={styles.botAvatar}>
      <Image source={brandImages.bot} style={{ width: 36, height: 36 }} contentFit="contain" />
    </View>
  );
}

function Bubble({ message }: { message: ChatMessage }) {
  const f = useFormat();
  if (message.role === 'user') {
    return (
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <View style={styles.userBubble}>
          <Text selectable style={styles.userText}>
            {message.content}
          </Text>
        </View>
        <Text style={[type.small, { fontSize: 11 }]}>{f.relative(message.created_at)}</Text>
      </View>
    );
  }
  return (
    <View style={styles.assistantRow}>
      <BotAvatar />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.assistantBubble}>
          <Markdown text={message.content} />
          {message.sources.length > 0 ? <Sources sources={message.sources} /> : null}
        </View>
        <Text style={[type.small, { fontSize: 11 }]}>{f.relative(message.created_at)}</Text>
      </View>
    </View>
  );
}

/** Numbered like the citations in the answer. */
function Sources({ sources }: { sources: SearchHit[] }) {
  const t = useT(chatStrings);
  return (
    <View style={styles.sources}>
      <Text style={styles.sourcesTitle}>{t('sources')}</Text>
      {sources.map((source, index) => (
        <Pressable
          key={source.chunk_id}
          onPress={() => openDocument(source.document_id)}
          accessibilityRole="link"
          style={({ pressed }) => [styles.source, pressed && { opacity: 0.6 }]}>
          <View style={styles.sourceNumber}>
            <Text style={styles.sourceNumberText}>{index + 1}</Text>
          </View>
          <Text numberOfLines={1} style={[type.small, { flex: 1, color: colors.text }]}>
            {source.document_title}
            {source.page_number ? ` · ${t('page', { page: source.page_number })}` : ''}
          </Text>
          <Ionicons name="open-outline" size={15} color={colors.primary} />
        </Pressable>
      ))}
    </View>
  );
}

function OptionsSheet({
  visible,
  conversation,
  onClose,
  onRename,
}: {
  visible: boolean;
  conversation: ConversationDetail;
  onClose: () => void;
  onRename: () => void;
}) {
  const t = useT(chatStrings);
  const tl = useT(conversationsStrings);
  const tc = useT(common);
  const f = useFormat();
  const queryClient = useQueryClient();
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (!visible) setPicking(false);
  }, [visible]);

  const openCases = useQuery({
    queryKey: ['issues', 'open-for-link'],
    queryFn: () => api.listIssues({ status: ['open', 'in_progress'], page_size: 50 }),
    enabled: visible && picking,
  });

  const refresh = (issueId?: string | null) => {
    queryClient.invalidateQueries({ queryKey: ['conversation', conversation.id] });
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
    if (issueId) queryClient.invalidateQueries({ queryKey: ['issue', issueId] });
    queryClient.invalidateQueries({ queryKey: ['issues'] });
  };

  const link = useMutation({
    mutationFn: (issueId: string | null) => api.linkConversationToIssue(conversation.id, issueId),
    onSuccess: (_updated, issueId) => {
      refresh(issueId ?? conversation.issue_id);
      onClose();
    },
    onError: (e) => Alert.alert(t('linkError'), errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteConversation(conversation.id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['conversation', conversation.id] });
      refresh(conversation.issue_id);
      onClose();
      router.back();
    },
    onError: (e) => Alert.alert(tl('deleteError'), errorMessage(e)),
  });

  const firstQuestion = conversation.messages.find((m) => m.role === 'user')?.content;

  const logAsIssue = () => {
    onClose();
    const params: Record<string, string> = { conversationId: conversation.id, title: conversation.title.slice(0, 200) };
    if (conversation.boiler_model) params.modelId = conversation.boiler_model.id;
    if (firstQuestion) params.description = firstQuestion;
    router.navigate({ pathname: '/add-issue', params });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={tc('close')} />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.sheetHeader}>
          <View style={{ flex: 1 }}>
            <Text style={type.h2} numberOfLines={2}>
              {picking ? t('chooseCase') : conversation.title}
            </Text>
            {!picking ? <Text style={type.small}>{t('started', { when: f.relative(conversation.created_at) })}</Text> : null}
          </View>
          <Pressable onPress={picking ? () => setPicking(false) : onClose} hitSlop={12} accessibilityRole="button">
            <Ionicons name={picking ? 'arrow-back' : 'close'} size={26} color={colors.navy} />
          </Pressable>
        </View>

        {picking ? (
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: space.sm }}>
            {openCases.isLoading ? (
              <LoadingState />
            ) : openCases.data?.items.length ? (
              openCases.data.items.map((issue) => (
                <Pressable
                  key={issue.id}
                  onPress={() => link.mutate(issue.id)}
                  disabled={link.isPending}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.caseRow, pressed && { opacity: 0.75 }]}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={type.small}>{issue.reference}</Text>
                    <Text style={type.title} numberOfLines={1}>
                      {issue.title}
                    </Text>
                    <IssueBadges issue={issue} />
                  </View>
                  {link.isPending && link.variables === issue.id ? (
                    <ActivityIndicator color={colors.primary} />
                  ) : (
                    <Ionicons name="link-outline" size={22} color={colors.primary} />
                  )}
                </Pressable>
              ))
            ) : (
              <EmptyState icon="clipboard-outline" title={t('noOpenCases')} />
            )}
          </ScrollView>
        ) : (
          <View style={{ gap: space.sm }}>
            <MenuRow icon="create-outline" title={tl('rename')} onPress={onRename} />
            {conversation.issue ? (
              <>
                <MenuRow
                  icon="clipboard-outline"
                  title={t('viewCase', { reference: conversation.issue.reference })}
                  onPress={() => {
                    onClose();
                    openIssue(conversation.issue!.id);
                  }}
                />
                <MenuRow
                  icon="unlink-outline"
                  title={t('detach', { reference: conversation.issue.reference })}
                  onPress={() => link.mutate(null)}
                  tone={{ fg: colors.slate, bg: colors.slateSoft }}
                />
              </>
            ) : (
              <>
                <MenuRow
                  icon="add-circle-outline"
                  title={t('logIssue')}
                  subtitle={t('logIssueBody')}
                  onPress={logAsIssue}
                />
                <MenuRow
                  icon="link-outline"
                  title={t('attachCase')}
                  subtitle={t('attachCaseBody')}
                  onPress={() => setPicking(true)}
                />
              </>
            )}
            <MenuRow
              icon="trash-outline"
              title={tl('delete')}
              tone={{ fg: colors.danger, bg: colors.dangerSoft }}
              onPress={() =>
                Alert.alert(tl('deleteTitle'), tl('deleteBody', { title: conversation.title }), [
                  { text: tc('cancel'), style: 'cancel' },
                  { text: tl('delete'), style: 'destructive', onPress: () => remove.mutate() },
                ])
              }
            />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  context: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: gutter,
    marginBottom: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  list: { paddingHorizontal: gutter, paddingVertical: space.lg, gap: space.lg, flexGrow: 1 },
  userBubble: {
    maxWidth: '85%',
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    borderBottomRightRadius: 4,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  userText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.white },
  assistantRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingRight: space.lg },
  botAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  assistantBubble: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderTopLeftRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.md,
  },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  sources: { borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: space.sm, gap: 6 },
  sourcesTitle: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.6, color: colors.muted },
  source: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 2 },
  sourceNumber: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceNumberText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary },
  failed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
  },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 46,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.field,
  },
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: gutter,
    paddingBottom: space.lg,
    gap: space.lg,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginTop: space.sm },
  sheetHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  caseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
});
