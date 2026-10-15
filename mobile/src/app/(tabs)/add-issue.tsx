import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { BoilerModelPicker, type PickedBoiler } from '@/components/BoilerModelPicker';
import { openIssue, useUnreadCount } from '@/components/domain';
import { FaultTypePicker } from '@/components/FaultTypePicker';
import { Avatar, BrandHeader, Button, Card, Field, HeaderIcon, Hero, Screen } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { addIssueStrings } from '@/i18n/strings/assist';
import { api, errorMessage } from '@/lib/api';
import { initials, priorityTone, useFormat } from '@/lib/format';
import { colors, fonts, radius, space, type } from '@/theme';
import type { IssuePriority } from '@/types';

const PRIORITIES: IssuePriority[] = ['low', 'medium', 'high', 'critical'];

type Params = {
  modelId?: string;
  serial?: string;
  site?: string;
  title?: string;
  description?: string;
  conversationId?: string;
  documentId?: string;
};

export default function AddIssueScreen() {
  const t = useT(addIssueStrings);
  const f = useFormat();
  const online = useOnline();
  const unread = useUnreadCount();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<Params>();

  const [picked, setPicked] = useState<PickedBoiler>({ model: null });
  const [faultTypeId, setFaultTypeId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<IssuePriority>('medium');
  const [serial, setSerial] = useState('');
  const [site, setSite] = useState('');
  const [conversationIds, setConversationIds] = useState<string[]>([]);
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [showErrors, setShowErrors] = useState(false);

  // The tab stays mounted, so apply each new set of prefill params as it arrives.
  const paramKey = JSON.stringify(params);
  useEffect(() => {
    if (params.title) setTitle(params.title);
    if (params.description) setDescription(params.description);
    if (params.serial) setSerial(params.serial);
    if (params.site) setSite(params.site);
    const conversationId = params.conversationId;
    if (conversationId) setConversationIds((ids) => (ids.includes(conversationId) ? ids : [...ids, conversationId]));
    const documentId = params.documentId;
    if (documentId) setDocumentIds((ids) => (ids.includes(documentId) ? ids : [...ids, documentId]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramKey]);

  const preselected = useQuery({
    queryKey: ['boiler-model', params.modelId],
    queryFn: () => api.getBoilerModel(params.modelId!),
    enabled: Boolean(params.modelId),
  });
  useEffect(() => {
    const m = preselected.data;
    if (m) setPicked({ model: { id: m.id, name: m.name, model_number: m.model_number } });
  }, [preselected.data]);

  const onPick = (next: PickedBoiler) => {
    setPicked(next);
    // A registered boiler carries its own serial and site.
    if (next.boiler) {
      if (next.boiler.serial_number) setSerial(next.boiler.serial_number);
      if (next.boiler.site_name) setSite(next.boiler.site_name);
    }
  };

  const reset = () => {
    setPicked({ model: null });
    setFaultTypeId(null);
    setTitle('');
    setDescription('');
    setPriority('medium');
    setSerial('');
    setSite('');
    setConversationIds([]);
    setDocumentIds([]);
    setShowErrors(false);
    router.setParams({
      modelId: undefined,
      serial: undefined,
      site: undefined,
      title: undefined,
      description: undefined,
      conversationId: undefined,
      documentId: undefined,
    });
  };

  const create = useMutation({
    mutationFn: () =>
      api.createIssue({
        title: title.trim(),
        description: description.trim(),
        priority,
        boiler_model_id: picked.model?.id ?? null,
        fault_type_id: faultTypeId,
        serial_number: serial.trim() || null,
        site_name: site.trim() || null,
        conversation_ids: conversationIds,
        document_ids: documentIds,
      }),
    onSuccess: (issue) => {
      queryClient.setQueryData(['issue', issue.id], issue);
      queryClient.invalidateQueries({ queryKey: ['issues'] });
      queryClient.invalidateQueries({ queryKey: ['issue-stats'] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      for (const id of conversationIds) queryClient.invalidateQueries({ queryKey: ['conversation', id] });
      reset();
      openIssue(issue.id);
    },
    onError: (e) => Alert.alert(t('createError'), errorMessage(e)),
  });

  const submit = () => {
    if (!title.trim() || !description.trim()) {
      setShowErrors(true);
      return;
    }
    create.mutate();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        header={
          <View>
            <BrandHeader
              logoWidth={140}
              right={
                <>
                  <HeaderIcon
                    icon="notifications-outline"
                    label={t('notifications')}
                    badge={unread}
                    onPress={() => router.push('/notifications')}
                  />
                  <Avatar label={initials(user?.full_name)} onPress={() => router.navigate('/profile')} />
                </>
              }
            />
            <Hero lead={t('lead')} accent={t('accent')} description={t('description')} />
          </View>
        }>
        <BoilerModelPicker value={picked.model} onChange={onPick} />

        <Field
          label={t('summary')}
          icon="alert-circle-outline"
          value={title}
          onChangeText={setTitle}
          placeholder={t('summaryPlaceholder')}
          maxLength={200}
          error={showErrors && !title.trim() ? t('summaryError') : undefined}
        />
        <Field
          label={t('details')}
          icon="document-text-outline"
          value={description}
          onChangeText={setDescription}
          placeholder={t('detailsPlaceholder')}
          multiline
          maxLength={10000}
          error={showErrors && !description.trim() ? t('detailsError') : undefined}
        />

        <FaultTypePicker value={faultTypeId} onChange={setFaultTypeId} />

        <View style={{ gap: space.sm }}>
          <Text style={type.label}>{t('priority')}</Text>
          <View style={styles.priorities}>
            {PRIORITIES.map((p) => {
              const tone = priorityTone(p);
              const selected = priority === p;
              return (
                <Pressable
                  key={p}
                  onPress={() => setPriority(p)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[
                    styles.priority,
                    selected
                      ? { backgroundColor: tone.bg, borderColor: tone.fg }
                      : { backgroundColor: colors.white, borderColor: colors.border },
                  ]}>
                  <View style={[styles.priorityDot, { backgroundColor: tone.fg }]} />
                  <Text style={[styles.priorityText, { color: selected ? tone.fg : colors.navy }]}>{f.priority(p)}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.row}>
          <Field
            containerStyle={{ flex: 1 }}
            label={t('serial')}
            value={serial}
            onChangeText={setSerial}
            placeholder={t('optional')}
            autoCapitalize="characters"
            maxLength={120}
          />
          <Field
            containerStyle={{ flex: 1 }}
            label={t('site')}
            value={site}
            onChangeText={setSite}
            placeholder={t('optional')}
            maxLength={200}
          />
        </View>

        {conversationIds.length + documentIds.length > 0 ? (
          <Card tint style={{ gap: space.md }}>
            <Text style={type.h3}>{t('attached')}</Text>
            {conversationIds.map((id) => (
              <AttachedConversation
                key={id}
                id={id}
                label={t('attachedConversation')}
                onRemove={() => setConversationIds((ids) => ids.filter((x) => x !== id))}
              />
            ))}
            {documentIds.map((id) => (
              <AttachedDocument
                key={id}
                id={id}
                label={t('attachedDocument')}
                onRemove={() => setDocumentIds((ids) => ids.filter((x) => x !== id))}
              />
            ))}
          </Card>
        ) : null}

        {!online ? (
          <View style={styles.offline}>
            <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
            <Text style={[type.small, { flex: 1, color: colors.text }]}>{t('offlineNote')}</Text>
          </View>
        ) : null}

        <Button
          title={t('submit')}
          iconRight="add-circle-outline"
          onPress={submit}
          loading={create.isPending}
          disabled={!online}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

function AttachedConversation({ id, label, onRemove }: { id: string; label: string; onRemove: () => void }) {
  const conversation = useQuery({ queryKey: ['conversation', id], queryFn: () => api.getConversation(id) });
  return <Attachment icon="chatbubbles-outline" label={label} title={conversation.data?.title} onRemove={onRemove} />;
}

function AttachedDocument({ id, label, onRemove }: { id: string; label: string; onRemove: () => void }) {
  const document = useQuery({ queryKey: ['document', id], queryFn: () => api.getDocument(id) });
  return <Attachment icon="document-text-outline" label={label} title={document.data?.title} onRemove={onRemove} />;
}

function Attachment({
  icon,
  label,
  title,
  onRemove,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  title: string | undefined;
  onRemove: () => void;
}) {
  return (
    <View style={styles.attachment}>
      <View style={styles.attachmentIcon}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={type.small}>{label}</Text>
        <Text style={type.title} numberOfLines={1}>
          {title ?? '…'}
        </Text>
      </View>
      <Pressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove">
        <Ionicons name="close-circle" size={22} color={colors.subtle} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  priorities: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  priority: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  priorityDot: { width: 8, height: 8, borderRadius: 4 },
  priorityText: { fontFamily: fonts.medium, fontSize: 14 },
  row: { flexDirection: 'row', gap: space.md },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  attachmentIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
  },
});
