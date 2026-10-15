import { useQuery } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/components/ui';
import { defineStrings, useT } from '@/i18n';
import { api } from '@/lib/api';
import { space, type } from '@/theme';

export const faultStrings = defineStrings({
  en: {
    label: 'What kind of fault?',
    optional: 'Optional — it helps HERZ spot the faults that come up most often.',
    faultType: 'Fault type',
    notSure: 'Not sure',
    none: 'Not categorised',
    loading: 'Loading fault types…',
  },
  it: {
    label: 'Che tipo di guasto?',
    optional: 'Facoltativo — aiuta HERZ a capire quali guasti sono più frequenti.',
    faultType: 'Tipo di guasto',
    notSure: 'Non so',
    none: 'Non classificato',
    loading: 'Caricamento tipi di guasto…',
  },
});

/** Fault types are an admin-managed list; the chips mirror whatever it contains. */
export function useFaultTypes() {
  return useQuery({
    queryKey: ['fault-types'],
    queryFn: api.faultTypes,
    staleTime: 24 * 60 * 60_000,
  });
}

export function FaultTypePicker({
  value,
  onChange,
  label,
  hint,
  disabled,
}: {
  value: string | null;
  onChange: (faultTypeId: string | null) => void;
  label?: string | null;
  hint?: string | null;
  disabled?: boolean;
}) {
  const t = useT(faultStrings);
  const faultTypes = useFaultTypes();
  const items = faultTypes.data ?? [];

  if (!faultTypes.isLoading && items.length === 0) return null;

  return (
    <View style={{ gap: space.sm }}>
      {label !== null ? <Text style={type.label}>{label ?? t('label')}</Text> : null}
      {faultTypes.isLoading ? (
        <Text style={type.small}>{t('loading')}</Text>
      ) : (
        <View style={styles.wrap}>
          <Chip label={t('notSure')} selected={!value} onPress={() => !disabled && onChange(null)} />
          {items.map((fault) => (
            <Chip
              key={fault.id}
              label={fault.name}
              selected={value === fault.id}
              onPress={() => !disabled && onChange(value === fault.id ? null : fault.id)}
            />
          ))}
        </View>
      )}
      {hint !== null ? <Text style={type.small}>{hint ?? t('optional')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
