import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius, space, type } from '@/theme';

/** A large, tappable choice: icon disc, eyebrow label, title and description. */
export function OptionCard({
  eyebrow,
  title,
  description,
  icon,
  onPress,
  busy,
  disabled,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  icon: ReactNode;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: busy || disabled, busy }}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }, disabled && { opacity: 0.55 }]}>
      <View style={styles.icon}>{icon}</View>
      <View style={{ flex: 1, gap: 2 }}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={type.h3}>{title}</Text>
        <Text style={type.bodyMuted}>{description}</Text>
      </View>
      {busy ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <Ionicons name="chevron-forward" size={22} color={colors.navy} />
      )}
    </Pressable>
  );
}

/** Two-column topic tile from the AI Assistant design. */
export function TopicTile({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.topic, pressed && { opacity: 0.75 }]}>
      {icon}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.topicTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.topicSubtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.navy} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#E0EFE6',
    backgroundColor: colors.primaryTint,
  },
  icon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.6,
    color: colors.primary,
    textTransform: 'uppercase',
  },
  topic: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 76,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
  },
  topicTitle: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.navy },
  topicSubtitle: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 14, color: colors.muted },
});
