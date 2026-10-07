import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { LANGUAGES, useLanguage, useT, type Language } from '@/i18n';
import { profileStrings } from '@/i18n/strings/account';
import { colors, fonts, gutter, radius, shadow, space, type } from '@/theme';

export function languageLabel(language: Language) {
  return LANGUAGES.find((l) => l.value === language)?.label ?? language;
}

/** Bottom sheet listing the app languages; selection is persisted by LanguageProvider. */
export function LanguageSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT(profileStrings);
  const { language, setLanguage } = useLanguage();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={[type.h2, { marginBottom: space.sm }]}>{t('chooseLanguage')}</Text>
          {LANGUAGES.map((option) => {
            const selected = option.value === language;
            return (
              <Pressable
                key={option.value}
                onPress={() => {
                  setLanguage(option.value);
                  onClose();
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.option, selected && styles.optionSelected]}>
                <Ionicons name="globe-outline" size={22} color={selected ? colors.primary : colors.navy} />
                <Text style={[type.title, { flex: 1, color: selected ? colors.primary : colors.navy }]}>
                  {option.label}
                </Text>
                {selected ? <Ionicons name="checkmark-circle" size={22} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** The login screen's "🌐 English ⌄" control. */
export function LanguageButton() {
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Language"
        style={styles.button}>
        <Ionicons name="globe-outline" size={14} color={colors.navy} />
        <Text style={styles.buttonText}>{languageLabel(language)}</Text>
        <Ionicons name="chevron-down" size={14} color={colors.navy} />
      </Pressable>
      <LanguageSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: gutter,
    paddingBottom: space.xxl,
    gap: space.sm,
    ...shadow,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  buttonText: { fontFamily: fonts.medium, fontSize: 12, color: colors.navy },
});
