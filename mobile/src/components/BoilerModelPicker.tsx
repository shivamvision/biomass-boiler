import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BoilerPhoto } from '@/components/domain';
import { EmptyState, ErrorState, LoadingState, SearchBar } from '@/components/ui';
import { useDebounced } from '@/hooks/useDebounced';
import { defineStrings, useT } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { modelLabel } from '@/lib/format';
import { colors, fonts, gutter, radius, space, type } from '@/theme';
import type { BoilerModelBrief, UserBoiler } from '@/types';

const strings = defineStrings({
  en: {
    label: 'Boiler model',
    placeholder: 'Select the boiler model',
    title: 'Choose boiler model',
    search: 'Search by model name, code or keyword...',
    myBoilers: 'My boilers',
    allModels: 'All models',
    clear: 'Clear selection',
    none: 'No boiler models found',
    noneHint: 'Try another search, or ask an administrator to add the model.',
    serial: 'S/N {serial}',
  },
  it: {
    label: 'Modello caldaia',
    placeholder: 'Seleziona il modello',
    title: 'Scegli il modello',
    search: 'Cerca per nome, codice o parola chiave...',
    myBoilers: 'Le mie caldaie',
    allModels: 'Tutti i modelli',
    clear: 'Annulla selezione',
    none: 'Nessun modello trovato',
    noneHint: 'Prova un’altra ricerca o chiedi a un amministratore di aggiungere il modello.',
    serial: 'Matr. {serial}',
  },
});

export interface PickedBoiler {
  model: BoilerModelBrief | null;
  /** Set when the engineer picked one of their registered boilers. */
  boiler?: UserBoiler;
}

/**
 * Field that opens a full-screen list of boiler models, with the engineer's
 * registered boilers first (picking one also carries its serial and site).
 */
export function BoilerModelPicker({
  value,
  onChange,
  label,
  showMyBoilers = true,
}: {
  value: BoilerModelBrief | null;
  onChange: (picked: PickedBoiler) => void;
  label?: string;
  showMyBoilers?: boolean;
}) {
  const t = useT(strings);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search.trim(), 250);

  const models = useQuery({
    queryKey: ['boiler-models', 'picker', debounced],
    queryFn: () => api.listBoilerModels({ search: debounced || undefined, page_size: 50 }),
    enabled: open,
  });
  const mine = useQuery({ queryKey: ['my-boilers'], queryFn: api.myBoilers, enabled: open && showMyBoilers });

  const close = () => {
    setOpen(false);
    setSearch('');
  };
  const choose = (picked: PickedBoiler) => {
    onChange(picked);
    close();
  };

  const myBoilers = debounced ? [] : (mine.data ?? []);

  return (
    <View style={{ gap: 6 }}>
      <Text style={type.label}>{label ?? t('label')}</Text>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={styles.field}>
        <Ionicons name="flame-outline" size={20} color={value ? colors.primary : colors.navy} />
        <Text numberOfLines={1} style={[styles.fieldText, !value && { color: colors.subtle }]}>
          {modelLabel(value) ?? t('placeholder')}
        </Text>
        <Ionicons name="chevron-down" size={20} color={colors.muted} />
      </Pressable>

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <Text style={type.h2}>{t('title')}</Text>
            <Pressable onPress={close} hitSlop={12} accessibilityRole="button">
              <Ionicons name="close" size={26} color={colors.navy} />
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: gutter }}>
            <SearchBar value={search} onChangeText={setSearch} placeholder={t('search')} autoFocus />
          </View>

          {models.isLoading ? (
            <LoadingState />
          ) : models.isError ? (
            <ErrorState message={errorMessage(models.error)} onRetry={() => models.refetch()} />
          ) : (
            <FlatList
              data={models.data?.items ?? []}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: gutter, gap: space.sm }}
              ListHeaderComponent={
                <View style={{ gap: space.sm, marginBottom: space.sm }}>
                  {value ? (
                    <Pressable onPress={() => choose({ model: null })} hitSlop={6}>
                      <Text style={{ fontFamily: fonts.semibold, color: colors.danger }}>{t('clear')}</Text>
                    </Pressable>
                  ) : null}
                  {myBoilers.length > 0 && (
                    <>
                      <Text style={type.h3}>{t('myBoilers')}</Text>
                      {myBoilers.map((boiler) => (
                        <Option
                          key={boiler.id}
                          title={boiler.nickname || boiler.boiler_model?.name || boiler.serial_number || '—'}
                          subtitle={[
                            boiler.boiler_model?.name,
                            boiler.serial_number ? t('serial', { serial: boiler.serial_number }) : null,
                            boiler.site_name,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                          imageUrl={boiler.boiler_model?.image_url}
                          selected={false}
                          onPress={() =>
                            choose({
                              model: boiler.boiler_model
                                ? {
                                    id: boiler.boiler_model.id,
                                    name: boiler.boiler_model.name,
                                    model_number: boiler.boiler_model.model_number,
                                  }
                                : null,
                              boiler,
                            })
                          }
                        />
                      ))}
                      <Text style={[type.h3, { marginTop: space.sm }]}>{t('allModels')}</Text>
                    </>
                  )}
                </View>
              }
              ListEmptyComponent={<EmptyState icon="flame-outline" title={t('none')} description={t('noneHint')} />}
              renderItem={({ item }) => (
                <Option
                  title={item.name}
                  subtitle={[item.model_number, item.fuel_type].filter(Boolean).join(' · ')}
                  imageUrl={item.image_url}
                  selected={item.id === value?.id}
                  onPress={() => choose({ model: { id: item.id, name: item.name, model_number: item.model_number } })}
                />
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function Option({
  title,
  subtitle,
  imageUrl,
  selected,
  onPress,
}: {
  title: string;
  subtitle?: string;
  imageUrl: string | null | undefined;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.option, selected && { borderColor: colors.primary, backgroundColor: colors.primaryTint }]}>
      <BoilerPhoto imageUrl={imageUrl} style={{ width: 44, height: 54 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.title}>{title}</Text>
        {subtitle ? <Text style={type.small}>{subtitle}</Text> : null}
      </View>
      {selected ? <Ionicons name="checkmark-circle" size={24} color={colors.primary} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 56,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.white,
  },
  fieldText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.text },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    paddingVertical: space.lg,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
  },
});
