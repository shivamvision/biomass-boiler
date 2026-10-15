import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { DocumentCard, IssueBadges, openConversation } from '@/components/domain';
import { FaultTypePicker, faultStrings } from '@/components/FaultTypePicker';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { issueStrings } from '@/i18n/strings/assist';
import { api, errorMessage } from '@/lib/api';
import { modelLabel, useFormat } from '@/lib/format';
import { colors, fonts, radius, space, type } from '@/theme';
import type { IssueDetail, IssueStatus } from '@/types';

export default function IssueScreen() {
  const t = useT(issueStrings);
  const fault = useT(faultStrings);
  const f = useFormat();
  const online = useOnline();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const issue = useQuery({ queryKey: ['issue', id], queryFn: () => api.getIssue(id) });

  const [resolving, setResolving] = useState(false);
  const [notes, setNotes] = useState('');

  const update = useMutation({
    mutationFn: (payload: { status?: IssueStatus; resolution_notes?: string | null; fault_type_id?: string | null }) =>
      api.updateIssue(id, payload),
    onSuccess: (updated: IssueDetail) => {
      queryClient.setQueryData(['issue', id], updated);
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['issue-stats'] });
      setResolving(false);
    },
    onError: (e) => Alert.alert(t('updateError'), errorMessage(e)),
  });

  const askAi = useMutation({
    mutationFn: () => api.createConversation({ issue_id: id, title: `${issue.data!.reference}: ${issue.data!.title}`.slice(0, 200) }),
    onSuccess: (conversation) => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      queryClient.invalidateQueries({ queryKey: ['issue', id] });
      const i = issue.data!;
      openConversation(conversation.id, { draft: [i.title, i.description].filter(Boolean).join('\n\n') });
    },
    onError: (e) => Alert.alert(t('startError'), errorMessage(e)),
  });

  if (issue.isLoading || !issue.data) {
    return (
      <Screen header={<PageHeader title="" />}>
        {issue.isError ? (
          <ErrorState message={errorMessage(issue.error)} onRetry={() => issue.refetch()} />
        ) : (
          <LoadingState />
        )}
      </Screen>
    );
  }

  const i = issue.data;
  const active = i.status === 'open' || i.status === 'in_progress';
  const details = [
    [t('boilerModel'), modelLabel(i.boiler_model)],
    [fault('faultType'), i.fault_type?.name],
    [t('serial'), i.serial_number],
    [t('site'), i.site_name],
    [t('assistance'), i.assistance_method ? t(`method_${i.assistance_method}`) : null],
    [t('reported'), i.reporter ? t('reportedBy', { date: f.dateTime(i.created_at), name: i.reporter.full_name }) : f.dateTime(i.created_at)],
    [t('resolvedAt'), i.resolved_at ? f.dateTime(i.resolved_at) : null],
  ].filter(([, value]) => value) as [string, string][];

  const browseDocs = () =>
    router.push({
      pathname: '/documents/browse',
      params: i.boiler_model ? { issueId: i.id, boilerModelId: i.boiler_model.id } : { issueId: i.id },
    });

  return (
    <Screen refreshing={issue.isRefetching} onRefresh={() => issue.refetch()} header={<PageHeader title={i.reference} />}>
      <View style={{ gap: space.sm }}>
        <IssueBadges issue={i} />
        <Text style={type.h1}>{i.title}</Text>
        <Text style={type.body}>{i.description}</Text>
      </View>

      <Card style={{ gap: space.md }}>
        {details.map(([label, value]) => (
          <View key={label} style={styles.detail}>
            <Text style={type.bodyMuted}>{label}</Text>
            <Text style={[type.title, styles.detailValue]}>{value}</Text>
          </View>
        ))}
      </Card>

      {i.resolution_notes ? (
        <Card tint>
          <Text style={styles.eyebrow}>{t('resolution')}</Text>
          <Text style={type.body}>{i.resolution_notes}</Text>
        </Card>
      ) : null}

      {active ? (
        <Card>
          <FaultTypePicker
            value={i.fault_type?.id ?? null}
            onChange={(faultTypeId) => update.mutate({ fault_type_id: faultTypeId })}
            disabled={!online || update.isPending}
          />
        </Card>
      ) : null}

      {active && !resolving ? (
        <View style={{ gap: space.md }}>
          <SectionHeader title={t('getHelp')} />
          <HelpRow
            icon={<MaterialCommunityIcons name="robot-outline" size={26} color={colors.primary} />}
            title={t('askAi')}
            busy={askAi.isPending}
            disabled={!online}
            onPress={() => askAi.mutate()}
          />
          <HelpRow
            icon={<Ionicons name="book-outline" size={24} color={colors.primary} />}
            title={t('browseDocs')}
            onPress={browseDocs}
          />
          <View style={styles.row}>
            {i.status === 'open' ? (
              <Button
                title={t('startWork')}
                icon="construct-outline"
                variant="outline"
                style={{ flex: 1 }}
                disabled={!online}
                loading={update.isPending}
                onPress={() => update.mutate({ status: 'in_progress' })}
              />
            ) : null}
            <Button
              title={t('markResolved')}
              icon="checkmark-done"
              variant="soft"
              style={{ flex: 1 }}
              disabled={!online}
              onPress={() => {
                setNotes(i.resolution_notes ?? '');
                setResolving(true);
              }}
            />
          </View>
        </View>
      ) : null}

      {resolving ? (
        <Card style={{ gap: space.md }}>
          <Field
            label={t('howFixed')}
            value={notes}
            onChangeText={setNotes}
            placeholder={t('howFixedPlaceholder')}
            multiline
          />
          <View style={styles.row}>
            <Button title={f.t('cancel')} variant="outline" style={{ flex: 1 }} onPress={() => setResolving(false)} />
            <Button
              title={t('resolve')}
              style={{ flex: 1 }}
              loading={update.isPending}
              onPress={() => update.mutate({ status: 'resolved', resolution_notes: notes.trim() || null })}
            />
          </View>
        </Card>
      ) : null}

      {!active ? (
        <Button
          title={t('reopen')}
          icon="refresh"
          variant="outline"
          disabled={!online}
          loading={update.isPending}
          onPress={() => update.mutate({ status: 'open' })}
        />
      ) : null}

      <SectionHeader title={t('conversations', { n: i.conversations.length })} />
      {i.conversations.length ? (
        i.conversations.map((conversation) => (
          <Pressable
            key={conversation.id}
            onPress={() => openConversation(conversation.id)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.conversation, pressed && { opacity: 0.8 }]}>
            <View style={styles.conversationIcon}>
              <Ionicons name="chatbubbles-outline" size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.title} numberOfLines={1}>
                {conversation.title}
              </Text>
              <Text style={type.small}>{f.relative(conversation.last_message_at ?? conversation.created_at)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.navy} />
          </Pressable>
        ))
      ) : (
        <Text style={type.bodyMuted}>{t('noConversations')}</Text>
      )}

      <SectionHeader title={t('documents', { n: i.documents.length })} />
      {i.documents.length ? (
        i.documents.map((document) => <DocumentCard key={document.id} document={document} issueId={i.id} />)
      ) : (
        <EmptyState icon="document-text-outline" title={t('noDocuments')} />
      )}
    </Screen>
  );
}

function HelpRow({
  icon,
  title,
  onPress,
  busy,
  disabled,
}: {
  icon: React.ReactNode;
  title: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.help, pressed && { opacity: 0.8 }, disabled && { opacity: 0.55 }]}>
      <View style={styles.helpIcon}>{icon}</View>
      <Text style={[type.h3, { flex: 1 }]}>{title}</Text>
      <Ionicons name={busy ? 'hourglass-outline' : 'chevron-forward'} size={22} color={colors.navy} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  detail: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  detailValue: { flexShrink: 1, textAlign: 'right' },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, color: colors.primary, textTransform: 'uppercase' },
  row: { flexDirection: 'row', gap: space.sm },
  help: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#E0EFE6',
    backgroundColor: colors.primaryTint,
  },
  helpIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  conversation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  conversationIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
