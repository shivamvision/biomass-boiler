import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { brandImages, OfflineBanner, PageDecor } from '@/components/ui';
import { colors, gutter, radius, space, type } from '@/theme';

/** Shared frame for the signed-out screens: decor, keyboard handling, wave footer. */
export function AuthLayout({ children, top }: { children: ReactNode; top?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.page}>
      <PageDecor />
      <Image source={brandImages.leaf} style={styles.leaf} contentFit="contain" />
      <View style={{ height: insets.top }} />
      <OfflineBanner />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          {top}
          <View style={styles.body}>{children}</View>
          <Image source={brandImages.wave} style={styles.wave} contentFit="cover" />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Inline error / success message under a form. */
export function FormMessage({ message, tone = 'error' }: { message: string | null | undefined; tone?: 'error' | 'success' }) {
  if (!message) return null;
  const error = tone === 'error';
  return (
    <View style={[styles.message, { backgroundColor: error ? colors.dangerSoft : colors.primarySoft }]}>
      <Ionicons
        name={error ? 'alert-circle' : 'checkmark-circle'}
        size={20}
        color={error ? colors.danger : colors.primary}
      />
      <Text style={[type.body, { flex: 1, fontSize: 14, color: error ? colors.dangerText : colors.primary }]}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1 },
  body: { flexGrow: 1, paddingHorizontal: gutter, gap: space.lg },
  wave: { width: '100%', aspectRatio: 880 / 256, marginTop: space.lg },
  leaf: { position: 'absolute', right: -20, top: 300, width: 70, height: 140, opacity: 0.7, transform: [{ scaleX: -1 }] },
  message: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md },
});
