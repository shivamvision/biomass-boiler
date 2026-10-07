import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { composerStrings } from '@/i18n/strings/assist';
import { colors, fonts, gutter, space } from '@/theme';

/** The design's AI composer: sparkles, rounded input, round green send button. */
export function Composer({
  value,
  onChangeText,
  onSend,
  busy,
  bottomInset = true,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  busy?: boolean;
  /** Pad for the home indicator (off when a tab bar already sits below). */
  bottomInset?: boolean;
}) {
  const t = useT(composerStrings);
  const online = useOnline();
  const insets = useSafeAreaInsets();
  const canSend = online && !busy && value.trim().length > 0;

  return (
    <View style={[styles.bar, { paddingBottom: bottomInset ? Math.max(insets.bottom, space.sm) : space.sm }]}>
      <View style={styles.field}>
        <Ionicons name="sparkles-outline" size={22} color={colors.navy} style={styles.sparkles} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={online ? t('placeholder') : t('offlinePlaceholder')}
          placeholderTextColor={colors.subtle}
          editable={online}
          multiline
          maxLength={4000}
          style={styles.input}
        />
        <Pressable
          onPress={onSend}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={t('send')}
          style={[styles.send, !canSend && { opacity: 0.45 }]}>
          {busy ? (
            <ActivityIndicator color={colors.white} size="small" />
          ) : (
            <Ionicons name="paper-plane-outline" size={22} color={colors.white} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: gutter,
    paddingTop: space.sm,
    backgroundColor: colors.background,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 30,
    backgroundColor: colors.white,
    paddingLeft: space.lg,
    paddingRight: 4,
    paddingVertical: 4,
    minHeight: 56,
  },
  sparkles: { marginBottom: 13 },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    paddingHorizontal: space.md,
    paddingTop: 13,
    paddingBottom: 13,
    maxHeight: 140,
  },
  send: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
