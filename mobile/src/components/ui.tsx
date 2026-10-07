/**
 * HERZ Energia design system primitives (see design/*.png).
 *
 * Page anatomy: <Screen> draws the white page with the soft green corner and
 * dot pattern, scrolls, and hosts either a <BrandHeader> (tab roots) or a
 * <PageHeader> (pushed screens) as its first child.
 */

import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { common } from '@/i18n/strings/common';
import type { Tone } from '@/lib/format';
import { colors, fonts, gutter, radius, shadow, space, type } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export const brandImages = {
  logo: require('@/assets/brand/logo.png'),
  lineup: require('@/assets/brand/lineup.png'),
  heroForest: require('@/assets/brand/hero-forest.png'),
  bot: require('@/assets/brand/assistant-bot.png'),
  cleanEnergy: require('@/assets/brand/clean-energy.png'),
  wave: require('@/assets/brand/wave.png'),
  leaf: require('@/assets/brand/leaf.png'),
  boiler: require('@/assets/brand/boiler-placeholder.png'),
};

/* ------------------------------------------------------------ Background */

/** The soft green blob top-left and the fading dot grid top-right. */
export function PageDecor({ dots = true }: { dots?: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={styles.blob} />
      {dots && (
        <View style={styles.dots}>
          {Array.from({ length: 8 }).map((_, row) => (
            <View key={row} style={styles.dotRow}>
              {Array.from({ length: 12 }).map((__, col) => (
                <View
                  key={col}
                  style={[
                    styles.dot,
                    // Fade towards the bottom-left, like the design's halftone.
                    { opacity: Math.max(0, 0.55 - row * 0.06 - (11 - col) * 0.035) },
                  ]}
                />
              ))}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- Screen */

export function Screen({
  children,
  header,
  refreshing,
  onRefresh,
  contentStyle,
  footer,
  decor = true,
  scroll = true,
}: {
  children: ReactNode;
  header?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  /** Pinned below the scroll area (e.g. a composer). */
  footer?: ReactNode;
  decor?: boolean;
  scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const body = (
    <>
      {header}
      <View style={[styles.content, contentStyle]}>{children}</View>
    </>
  );
  return (
    <View style={styles.page}>
      {decor && <PageDecor />}
      <View style={{ height: insets.top }} />
      <OfflineBanner />
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={Boolean(refreshing)}
                onRefresh={onRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            ) : undefined
          }>
          {body}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{body}</View>
      )}
      {footer}
    </View>
  );
}

export function OfflineBanner() {
  const online = useOnline();
  const t = useT(common);
  if (online) return null;
  return (
    <View style={styles.banner}>
      <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
      <Text style={[type.small, { color: colors.text }]}>{t('offlineBanner')}</Text>
    </View>
  );
}

/* --------------------------------------------------------------- Headers */

/** Tab-root header: HERZ logo left, optional actions right. */
export function BrandHeader({ right, logoWidth = 150 }: { right?: ReactNode; logoWidth?: number }) {
  return (
    <View style={styles.brandHeader}>
      <Image
        source={brandImages.logo}
        style={{ width: logoWidth, height: logoWidth / 2 }}
        contentFit="contain"
        accessibilityLabel="HERZ Energia"
      />
      <View style={styles.headerActions}>{right}</View>
    </View>
  );
}

/** Pushed-screen header: back chevron, title, optional right actions. */
export function PageHeader({
  title,
  right,
  onBack,
  hideBack,
}: {
  title: string;
  right?: ReactNode;
  onBack?: () => void;
  /** Tab roots use the page header style without a back arrow. */
  hideBack?: boolean;
}) {
  const t = useT(common);
  return (
    <View style={[styles.pageHeader, hideBack && { paddingHorizontal: gutter }]}>
      {hideBack ? null : (
        <Pressable
          onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('back')}>
          <Ionicons name="chevron-back" size={26} color={colors.navy} />
        </Pressable>
      )}
      <Text numberOfLines={1} style={[type.h2, { flex: 1 }]}>
        {title}
      </Text>
      <View style={styles.headerActions}>{right}</View>
    </View>
  );
}

export function HeaderIcon({
  icon,
  onPress,
  label,
  badge,
  color = colors.navy,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  badge?: number | boolean;
  color?: string;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={26} color={color} />
      {badge ? (
        <View style={[styles.iconBadge, typeof badge === 'boolean' && styles.iconDot]}>
          {typeof badge === 'number' && (
            <Text style={styles.iconBadgeText}>{badge > 9 ? '9+' : badge}</Text>
          )}
        </View>
      ) : null}
    </Pressable>
  );
}

export function Avatar({ label, size = 44, onPress }: { label: string; size?: number; onPress?: () => void }) {
  const avatar = (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={{ fontFamily: fonts.bold, color: colors.primary, fontSize: size * 0.38 }}>{label}</Text>
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button">
      {avatar}
    </Pressable>
  ) : (
    avatar
  );
}

/**
 * Title block with an illustration on the right: "Technical" / "Documentation"
 * in navy + green, a muted description, and product imagery.
 */
export function Hero({
  lead,
  accent,
  accentOnNewLine = true,
  description,
  image = brandImages.lineup,
  children,
}: {
  lead: string;
  accent: string;
  accentOnNewLine?: boolean;
  description?: string;
  image?: number;
  children?: ReactNode;
}) {
  return (
    <View style={styles.hero}>
      <View style={styles.heroText}>
        <Text style={type.display}>
          {lead}
          {accentOnNewLine ? '\n' : ' '}
          <Text style={{ color: colors.primary }}>{accent}</Text>
        </Text>
        {description ? <Text style={[type.bodyMuted, { marginTop: space.sm }]}>{description}</Text> : null}
        {children}
      </View>
      <Image source={image} style={styles.heroImage} contentFit="contain" />
    </View>
  );
}

/* ------------------------------------------------------------- Sections */

export function SectionHeader({
  title,
  onViewAll,
  action,
}: {
  title: string;
  onViewAll?: () => void;
  action?: ReactNode;
}) {
  const t = useT(common);
  return (
    <View style={styles.sectionHeader}>
      <Text style={type.h3}>{title}</Text>
      {action ??
        (onViewAll ? (
          <Pressable onPress={onViewAll} hitSlop={8} style={styles.viewAll} accessibilityRole="button">
            <Text style={styles.viewAllText}>{t('viewAll')}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.primary} />
          </Pressable>
        ) : null)}
    </View>
  );
}

export function Card({
  children,
  style,
  onPress,
  tint,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  /** Mint background with a soft green border, as on the "Add the Issue" card. */
  tint?: boolean;
}) {
  const cardStyle = [styles.card, tint && styles.cardTint, style];
  if (!onPress) return <View style={cardStyle}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [cardStyle, pressed && { opacity: 0.8 }]}>
      {children}
    </Pressable>
  );
}

/* --------------------------------------------------------------- Buttons */

type ButtonVariant = 'primary' | 'soft' | 'outline' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  iconRight,
  loading,
  disabled,
  style,
  compact,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const palette = {
    primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
    soft: { bg: colors.primarySoft, fg: colors.primary, border: colors.primarySoft },
    outline: { bg: colors.white, fg: colors.navy, border: colors.border },
    danger: { bg: '#FFF4F4', fg: '#E5484D', border: '#FBD5D8' },
    ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  }[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: palette.bg, borderColor: palette.border },
        pressed && !inactive && { opacity: 0.85 },
        inactive && { opacity: 0.5 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : icon ? (
        <Ionicons name={icon} size={compact ? 17 : 20} color={palette.fg} />
      ) : null}
      <Text
        numberOfLines={1}
        style={[type.button, compact && { fontSize: 14 }, { color: palette.fg }, iconRight && { flex: 1, textAlign: 'center' }]}>
        {title}
      </Text>
      {iconRight && !loading ? <Ionicons name={iconRight} size={22} color={palette.fg} /> : null}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  size = 44,
  tone = { fg: colors.primary, bg: colors.primarySoft },
  disabled,
  loading,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  size?: number;
  tone?: Tone;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: tone.bg, alignItems: 'center', justifyContent: 'center' },
        (pressed || disabled) && { opacity: 0.6 },
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={tone.fg} />
      ) : (
        <Ionicons name={icon} size={size * 0.48} color={tone.fg} />
      )}
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Inputs */

export function Field({
  label,
  icon,
  error,
  hint,
  secure,
  style,
  containerStyle,
  ref,
  ...props
}: TextInputProps & {
  label?: string;
  icon?: IconName;
  error?: string;
  hint?: string;
  /** Password field with a show/hide toggle. */
  secure?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  /** React 19 passes refs as a prop: lets forms move focus to the next field. */
  ref?: Ref<TextInput>;
}) {
  const [hidden, setHidden] = useState(true);
  const multiline = props.multiline;
  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      {label ? <Text style={type.label}>{label}</Text> : null}
      <View
        style={[
          styles.field,
          multiline && styles.fieldMultiline,
          { borderColor: error ? colors.danger : colors.border },
        ]}>
        {icon ? (
          <Ionicons name={icon} size={20} color={colors.navy} style={multiline ? { marginTop: 14 } : undefined} />
        ) : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.subtle}
          secureTextEntry={secure && hidden}
          style={[styles.input, multiline && styles.inputMultiline, style as StyleProp<TextStyle>]}
          {...props}
        />
        {secure ? (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityRole="button">
            <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={21} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={[type.small, { color: colors.danger }]}>{error}</Text>
      ) : hint ? (
        <Text style={type.small}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  onSubmit,
  onPress,
  onScan,
  onFilter,
  filterLabel,
  autoFocus,
  style,
}: {
  value?: string;
  onChangeText?: (text: string) => void;
  placeholder: string;
  onSubmit?: () => void;
  /** Render as a button that opens the search screen instead of an input. */
  onPress?: () => void;
  onScan?: () => void;
  onFilter?: () => void;
  filterLabel?: string;
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useT(common);
  const inner = (
    <>
      <Ionicons name="search-outline" size={22} color={colors.navy} />
      {onPress ? (
        <Text numberOfLines={1} style={[styles.searchText, { color: colors.subtle }]}>
          {placeholder}
        </Text>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.subtle}
          autoFocus={autoFocus}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          onSubmitEditing={onSubmit}
          style={styles.searchText}
        />
      )}
      {!onPress && value ? (
        <Pressable onPress={() => onChangeText?.('')} hitSlop={10} accessibilityLabel={t('close')}>
          <Ionicons name="close-circle" size={20} color={colors.subtle} />
        </Pressable>
      ) : null}
      {onScan ? (
        <Pressable onPress={onScan} hitSlop={10} accessibilityRole="button" accessibilityLabel="Scan">
          <Ionicons name="scan-outline" size={24} color={colors.navy} />
        </Pressable>
      ) : null}
      {onFilter ? (
        <Pressable onPress={onFilter} hitSlop={8} style={styles.filter} accessibilityRole="button">
          <Ionicons name="options-outline" size={20} color={colors.primary} />
          <Text style={styles.viewAllText}>{filterLabel ?? t('filter')}</Text>
        </Pressable>
      ) : null}
    </>
  );
  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="search" style={[styles.search, style]}>
        {inner}
      </Pressable>
    );
  }
  return <View style={[styles.search, style]}>{inner}</View>;
}

/* ---------------------------------------------------------- Chips/badges */

export function Chip({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon?: IconName;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, selected ? styles.chipSelected : styles.chipIdle]}>
      {icon ? <Ionicons name={icon} size={18} color={selected ? colors.primary : colors.navy} /> : null}
      <Text style={[styles.chipText, { color: selected ? colors.primary : colors.navy }]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -gutter }}
      contentContainerStyle={{ gap: space.sm, paddingHorizontal: gutter }}>
      {children}
    </ScrollView>
  );
}

export function Badge({ label, tone, icon }: { label: string; tone: Tone; icon?: IconName }) {
  return (
    <View style={[styles.badge, { backgroundColor: tone.bg }]}>
      {icon ? <Ionicons name={icon} size={13} color={tone.fg} /> : null}
      <Text style={[styles.badgeText, { color: tone.fg }]}>{label}</Text>
    </View>
  );
}

/* ----------------------------------------------------------------- Tiles */

/** Quick Access tile: mint rounded square with an icon, label underneath. */
export function IconTile({
  icon,
  label,
  onPress,
  renderIcon,
}: {
  icon?: IconName;
  label: string;
  onPress: () => void;
  renderIcon?: ReactNode;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.tile, pressed && { opacity: 0.7 }]}>
      <View style={styles.tileIcon}>
        {renderIcon ?? <Ionicons name={icon ?? 'apps-outline'} size={28} color={colors.primary} />}
      </View>
      <Text style={styles.tileLabel} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Profile-style row: mint circle icon, title, subtitle, chevron, in its own card. */
export function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
  tone = { fg: colors.primary, bg: colors.primarySoft },
}: {
  icon: IconName;
  title: string;
  subtitle?: string | null;
  onPress?: () => void;
  right?: ReactNode;
  tone?: Tone;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.75 }]}>
      <View style={[styles.menuIcon, { backgroundColor: tone.bg }]}>
        <Ionicons name={icon} size={24} color={tone.fg} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.h3} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={type.bodyMuted} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={22} color={colors.navy} /> : null)}
    </Pressable>
  );
}

/* ---------------------------------------------------------------- States */

export function LoadingState({ label }: { label?: string }) {
  const t = useT(common);
  return (
    <View style={styles.state}>
      <ActivityIndicator color={colors.primary} size="large" />
      <Text style={type.bodyMuted}>{label ?? t('loading')}</Text>
    </View>
  );
}

export function EmptyState({
  icon = 'file-tray-outline',
  title,
  description,
  action,
}: {
  icon?: IconName;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.state}>
      <View style={styles.stateIcon}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <Text style={[type.h3, { textAlign: 'center' }]}>{title}</Text>
      {description ? <Text style={[type.bodyMuted, { textAlign: 'center' }]}>{description}</Text> : null}
      {action}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT(common);
  return (
    <EmptyState
      icon="alert-circle-outline"
      title={t('loadError')}
      description={message}
      action={onRetry ? <Button title={t('retry')} variant="soft" compact onPress={onRetry} /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: gutter, gap: space.lg },
  blob: {
    position: 'absolute',
    top: -210,
    left: -150,
    width: 380,
    height: 380,
    borderRadius: 190,
    backgroundColor: colors.primaryTint,
  },
  dots: { position: 'absolute', top: 70, right: 6, gap: 9 },
  dotRow: { flexDirection: 'row', gap: 9 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#BFE0CD' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: gutter,
    paddingVertical: space.sm,
    backgroundColor: colors.warningSoft,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    paddingTop: space.sm,
    paddingBottom: space.sm,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: gutter - 4,
    paddingVertical: space.md,
  },
  iconBadge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.brandRed,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: colors.white,
  },
  iconDot: { minWidth: 12, width: 12, height: 12, top: -1, right: -1 },
  iconBadgeText: { color: colors.white, fontFamily: fonts.bold, fontSize: 10 },
  avatar: { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: gutter, marginBottom: space.md },
  heroText: { flex: 1.1, paddingRight: space.sm, zIndex: 1 },
  heroImage: { flex: 1, aspectRatio: 1.25, marginRight: -gutter },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: -space.xs },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  viewAllText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.sm,
    ...shadow,
  },
  cardTint: { backgroundColor: colors.primaryTint, borderColor: '#E0EFE6' },
  button: {
    minHeight: 54,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonCompact: { minHeight: 42, paddingHorizontal: space.md },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    backgroundColor: colors.white,
  },
  fieldMultiline: { alignItems: 'flex-start' },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.text, paddingVertical: 14 },
  inputMultiline: { minHeight: 120, textAlignVertical: 'top' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: space.lg,
    ...shadow,
  },
  searchText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, paddingVertical: 12 },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: space.md,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    height: 42,
    borderWidth: 1,
  },
  chipIdle: { backgroundColor: colors.white, borderColor: colors.border },
  chipSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft },
  chipText: { fontFamily: fonts.medium, fontSize: 14 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { fontFamily: fonts.medium, fontSize: 12 },
  tile: { width: 76, alignItems: 'center', gap: 8 },
  tileIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: '#E3F1E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 15, color: colors.navy, textAlign: 'center' },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
  menuIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  state: { alignItems: 'center', justifyContent: 'center', gap: space.md, paddingVertical: space.xxl * 1.5, paddingHorizontal: space.lg },
  stateIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
});
