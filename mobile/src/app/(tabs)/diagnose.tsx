import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { OptionCard } from '@/components/assist/OptionCard';
import { BoilerModelPicker, type PickedBoiler } from '@/components/BoilerModelPicker';
import { openConversation, useUnreadCount } from '@/components/domain';
import {
  Avatar,
  BrandHeader,
  Button,
  Card,
  ChipRow,
  Field,
  HeaderIcon,
  Hero,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { diagnoseStrings } from '@/i18n/strings/assist';
import { api, errorMessage } from '@/lib/api';
import { initials, modelLabel } from '@/lib/format';
import { colors, fonts, radius, space, type } from '@/theme';
import type { BoilerModelBrief } from '@/types';

const PROMPTS = ['prompt1', 'prompt2', 'prompt3', 'prompt4', 'prompt5', 'prompt6'] as const;

export default function DiagnoseScreen() {
  const t = useT(diagnoseStrings);
  const online = useOnline();
  const unread = useUnreadCount();
  const { user } = useAuth();
  const { modelId } = useLocalSearchParams<{ modelId?: string }>();

  const [picked, setPicked] = useState<PickedBoiler>({ model: null });
  const [symptom, setSymptom] = useState('');

  // Arriving from a boiler model's page pre-selects it.
  const preselected = useQuery({
    queryKey: ['boiler-model', modelId],
    queryFn: () => api.getBoilerModel(modelId!),
    enabled: Boolean(modelId),
  });
  useEffect(() => {
    const m = preselected.data;
    if (m) setPicked({ model: { id: m.id, name: m.name, model_number: m.model_number } });
  }, [preselected.data]);

  const model: BoilerModelBrief | null = picked.model;
  const serial = picked.boiler?.serial_number ?? undefined;
  const site = picked.boiler?.site_name ?? undefined;

  const askAi = useMutation({
    mutationFn: () => {
      const summary = symptom.trim().split('\n')[0]?.slice(0, 80);
      const label = modelLabel(model);
      const title = summary || (label ? t('chatTitleModel', { model: label }) : t('chatTitleGeneric'));
      return api.createConversation({ boiler_model_id: model?.id, title });
    },
    onSuccess: (conversation) => openConversation(conversation.id, symptom.trim() ? { draft: symptom.trim() } : {}),
    onError: (e) => Alert.alert(t('startError'), errorMessage(e)),
  });

  const browseDocs = () =>
    router.push({ pathname: '/documents/browse', params: model ? { boilerModelId: model.id } : {} });

  const addIssue = () => {
    const params: Record<string, string> = {};
    if (model) params.modelId = model.id;
    if (serial) params.serial = serial;
    if (site) params.site = site;
    if (symptom.trim()) params.description = symptom.trim();
    router.navigate({ pathname: '/add-issue', params });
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
        <BoilerModelPicker value={model} onChange={setPicked} />
        {picked.boiler && (serial || site) ? (
          <Text style={[type.small, { marginTop: -space.sm }]}>
            {[serial ? t('serialSite', { serial }) : null, site].filter(Boolean).join(' · ')}
          </Text>
        ) : null}

        <Field
          label={t('whatsHappening')}
          icon="chatbox-ellipses-outline"
          value={symptom}
          onChangeText={setSymptom}
          placeholder={t('symptomPlaceholder')}
          hint={t('symptomHint')}
          multiline
          maxLength={4000}
        />

        <View style={{ gap: space.sm }}>
          <Text style={type.label}>{t('commonChecks')}</Text>
          <ChipRow>
            {PROMPTS.map((key) => (
              <Pressable
                key={key}
                onPress={() => setSymptom((current) => (current.trim() ? `${current.trim()}\n${t(key)}` : t(key)))}
                accessibilityRole="button"
                style={styles.prompt}>
                <Ionicons name="add-circle-outline" size={16} color={colors.primary} />
                <Text style={styles.promptText}>{t(key)}</Text>
              </Pressable>
            ))}
          </ChipRow>
        </View>

        <SectionHeader title={t('howToProceed')} />
        {!online ? (
          <View style={styles.offline}>
            <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
            <Text style={[type.small, { flex: 1, color: colors.text }]}>{t('offlineNote')}</Text>
          </View>
        ) : null}
        <OptionCard
          eyebrow={t('option1')}
          title={t('askAi')}
          description={online ? t('askAiBody') : t('needsConnection')}
          icon={<MaterialCommunityIcons name="robot-outline" size={32} color={colors.primary} />}
          busy={askAi.isPending}
          disabled={!online}
          onPress={() => askAi.mutate()}
        />
        <OptionCard
          eyebrow={t('option2')}
          title={t('browseDocs')}
          description={model ? t('browseDocsBody') : t('browseDocsAny')}
          icon={<Ionicons name="book-outline" size={30} color={colors.primary} />}
          onPress={browseDocs}
        />

        <Card style={{ gap: space.md }}>
          <View style={styles.knownRow}>
            <View style={styles.knownIcon}>
              <MaterialCommunityIcons name="clipboard-alert-outline" size={28} color={colors.danger} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.h3}>{t('knownFaultTitle')}</Text>
              <Text style={type.bodyMuted}>{t('knownFaultBody')}</Text>
            </View>
          </View>
          <Button title={t('addIssue')} variant="soft" iconRight="add-circle-outline" onPress={addIssue} />
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  prompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  promptText: { fontFamily: fonts.medium, fontSize: 13, color: colors.navy },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
  },
  knownRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  knownIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
