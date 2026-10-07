import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FormMessage } from '@/components/account/AuthLayout';
import { BoilerModelPicker } from '@/components/BoilerModelPicker';
import { BoilerPhoto, openModel } from '@/components/domain';
import { Button, EmptyState, ErrorState, IconButton, LoadingState, PageHeader, Screen, Field } from '@/components/ui';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { boilerStrings } from '@/i18n/strings/account';
import { common } from '@/i18n/strings/common';
import { ApiError, api, errorMessage } from '@/lib/api';
import { modelLabel, useFormat } from '@/lib/format';
import { colors, gutter, radius, space, type } from '@/theme';
import type { BoilerModelBrief, UserBoiler, UserBoilerInput } from '@/types';

const BOILERS_KEY = ['my-boilers'];

export default function MyBoilersScreen() {
  const t = useT(boilerStrings);
  const tc = useT(common);
  const f = useFormat();
  const online = useOnline();
  const queryClient = useQueryClient();
  const boilers = useQuery({ queryKey: BOILERS_KEY, queryFn: api.myBoilers });
  const [editing, setEditing] = useState<UserBoiler | 'new' | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => api.removeBoiler(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BOILERS_KEY }),
    onError: (e) => Alert.alert(tc('genericError'), errorMessage(e)),
  });

  const confirmRemove = (boiler: UserBoiler) =>
    Alert.alert(t('deleteTitle'), t('deleteBody'), [
      { text: tc('cancel'), style: 'cancel' },
      { text: tc('remove'), style: 'destructive', onPress: () => remove.mutate(boiler.id) },
    ]);

  const list = boilers.data ?? [];

  return (
    <Screen
      header={
        <PageHeader
          title={t('title')}
          right={online ? <IconButton icon="add" label={t('add')} size={38} onPress={() => setEditing('new')} /> : undefined}
        />
      }
      refreshing={boilers.isRefetching}
      onRefresh={() => boilers.refetch()}>
      <View style={{ gap: space.xs }}>
        <Text style={type.display}>
          {t('lead')} <Text style={{ color: colors.primary }}>{t('accent')}</Text>
        </Text>
        <Text style={type.bodyMuted}>{t('intro')}</Text>
      </View>

      {boilers.isLoading ? (
        <LoadingState />
      ) : boilers.isError && !boilers.data ? (
        <ErrorState message={errorMessage(boilers.error)} onRetry={() => boilers.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState
          icon="flame-outline"
          title={t('empty')}
          description={t('emptyHint')}
          action={<Button title={t('add')} icon="add" compact disabled={!online} onPress={() => setEditing('new')} />}
        />
      ) : (
        <>
          {list.map((boiler) => (
            <View key={boiler.id} style={styles.card}>
              <Pressable
                onPress={() => boiler.boiler_model && openModel(boiler.boiler_model.id)}
                disabled={!boiler.boiler_model}
                accessibilityRole="button">
                <BoilerPhoto imageUrl={boiler.boiler_model?.image_url} style={styles.photo} />
              </Pressable>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={type.h3} numberOfLines={1}>
                  {boiler.nickname || boiler.boiler_model?.name || boiler.serial_number}
                </Text>
                <Text style={[type.bodyMuted, { color: boiler.boiler_model ? colors.primary : colors.muted }]} numberOfLines={1}>
                  {modelLabel(boiler.boiler_model) ?? t('unknownModel')}
                </Text>
                {boiler.serial_number ? <Text style={type.small}>{t('serialLabel', { serial: boiler.serial_number })}</Text> : null}
                {boiler.site_name ? (
                  <View style={styles.meta}>
                    <Ionicons name="location-outline" size={13} color={colors.muted} />
                    <Text style={type.small} numberOfLines={1}>
                      {boiler.site_name}
                    </Text>
                  </View>
                ) : null}
                {boiler.installed_on ? <Text style={type.small}>{t('installedLabel', { date: f.date(boiler.installed_on) })}</Text> : null}
              </View>
              <View style={{ gap: space.sm }}>
                <IconButton icon="create-outline" label={t('edit')} size={38} disabled={!online} onPress={() => setEditing(boiler)} />
                <IconButton
                  icon="trash-outline"
                  label={tc('remove')}
                  size={38}
                  tone={{ fg: colors.danger, bg: colors.dangerSoft }}
                  disabled={!online}
                  loading={remove.isPending && remove.variables === boiler.id}
                  onPress={() => confirmRemove(boiler)}
                />
              </View>
            </View>
          ))}
          <Button title={t('add')} icon="add" variant="soft" disabled={!online} onPress={() => setEditing('new')} />
        </>
      )}

      {editing ? (
        <BoilerForm boiler={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
    </Screen>
  );
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value: string) {
  if (!DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function BoilerForm({ boiler, onClose }: { boiler: UserBoiler | null; onClose: () => void }) {
  const t = useT(boilerStrings);
  const tc = useT(common);
  const queryClient = useQueryClient();

  const [model, setModel] = useState<BoilerModelBrief | null>(
    boiler?.boiler_model
      ? { id: boiler.boiler_model.id, name: boiler.boiler_model.name, model_number: boiler.boiler_model.model_number }
      : null,
  );
  const [nickname, setNickname] = useState(boiler?.nickname ?? '');
  const [serial, setSerial] = useState(boiler?.serial_number ?? '');
  const [site, setSite] = useState(boiler?.site_name ?? '');
  const [siteAddress, setSiteAddress] = useState(boiler?.site_address ?? '');
  const [installedOn, setInstalledOn] = useState(boiler?.installed_on ?? '');
  const [notes, setNotes] = useState(boiler?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const dateInvalid = installedOn.trim() !== '' && !isValidDate(installedOn.trim());
  const needsOne = !model && !serial.trim() && !nickname.trim();

  const save = useMutation({
    mutationFn: () => {
      const payload: UserBoilerInput = {
        boiler_model_id: model?.id ?? null,
        nickname: nickname.trim() || null,
        serial_number: serial.trim() || null,
        site_name: site.trim() || null,
        site_address: siteAddress.trim() || null,
        installed_on: installedOn.trim() || null,
        notes: notes.trim() || null,
      };
      return boiler ? api.updateBoiler(boiler.id, payload) : api.addBoiler(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BOILERS_KEY });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError && e.isNetwork ? tc('networkError') : errorMessage(e)),
  });

  const submit = () => {
    setShowErrors(true);
    if (dateInvalid || needsOne) return;
    setError(null);
    save.mutate();
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
        <View style={styles.sheetHeader}>
          <Text style={type.h2}>{boiler ? t('edit') : t('newBoiler')}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={tc('close')}>
            <Ionicons name="close" size={26} color={colors.navy} />
          </Pressable>
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <BoilerModelPicker value={model} onChange={({ model: picked }) => setModel(picked)} showMyBoilers={false} />
            <Field label={t('nickname')} value={nickname} onChangeText={setNickname} placeholder={t('nicknamePlaceholder')} maxLength={120} />
            <Field label={t('serial')} value={serial} onChangeText={setSerial} autoCapitalize="characters" maxLength={120} />
            <Field label={t('site')} value={site} onChangeText={setSite} maxLength={200} />
            <Field label={t('siteAddress')} value={siteAddress} onChangeText={setSiteAddress} multiline />
            <Field
              label={t('installedOn')}
              value={installedOn}
              onChangeText={setInstalledOn}
              placeholder="2024-05-31"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              hint={t('installedHint')}
              error={(showErrors || installedOn.length === 10) && dateInvalid ? t('invalidDate') : undefined}
            />
            <Field label={t('notes')} value={notes} onChangeText={setNotes} multiline />
            {showErrors && needsOne ? <FormMessage message={t('needsOne')} /> : null}
            <FormMessage message={error} />
            <Button title={tc('save')} icon="checkmark" onPress={submit} loading={save.isPending} />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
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
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    paddingVertical: space.lg,
  },
  form: { paddingHorizontal: gutter, paddingBottom: space.xxl, gap: space.lg },
});
