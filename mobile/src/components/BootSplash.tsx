import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { brandImages, PageDecor } from '@/components/ui';
import { defineStrings, useT } from '@/i18n';
import { colors, fonts, gutter, space, type } from '@/theme';

const strings = defineStrings({
  en: {
    platform: 'Technician Intelligence &\nDiagnostic Platform',
    ruleBased: 'Rule-Based\nDiagnostics',
    aiAssistant: 'AI Technical\nAssistant',
    knowledge: 'Smart Knowledge\nBase',
    offline: 'Online &\nOffline Access',
    tagline1: 'Sustainable Heating.',
    tagline2: 'Smart Solutions.',
    tagline3: 'For a Greener Tomorrow.',
    loading: 'Loading...',
    preparing: 'Preparing your workspace',
  },
  it: {
    platform: 'Piattaforma di Intelligenza\ne Diagnostica Tecnica',
    ruleBased: 'Diagnostica\nguidata',
    aiAssistant: 'Assistente\ntecnico AI',
    knowledge: 'Base di\nconoscenza',
    offline: 'Accesso online\ne offline',
    tagline1: 'Riscaldamento sostenibile.',
    tagline2: 'Soluzioni intelligenti.',
    tagline3: 'Per un domani più verde.',
    loading: 'Caricamento...',
    preparing: 'Stiamo preparando il tuo spazio di lavoro',
  },
});

/** The branded boot screen (design frame 1), faded out once the app is ready. */
export function BootSplash({ visible, progress }: { visible: boolean; progress: boolean[] }) {
  const t = useT(strings);
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(1)).current;
  const bar = useRef(new Animated.Value(0.15)).current;
  const [mounted, setMounted] = useState(true);

  const done = progress.filter(Boolean).length / progress.length;

  useEffect(() => {
    Animated.timing(bar, { toValue: Math.max(0.15, done), duration: 300, useNativeDriver: false }).start();
  }, [bar, done]);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      opacity.setValue(1);
      return;
    }
    Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setMounted(false));
  }, [visible, opacity]);

  if (!mounted) return null;

  const features: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string }[] = [
    { icon: 'git-network-outline', label: t('ruleBased') },
    { icon: 'chatbubbles-outline', label: t('aiAssistant') },
    { icon: 'book-outline', label: t('knowledge') },
    { icon: 'cloud-download-outline', label: t('offline') },
  ];

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, styles.root, { opacity, paddingTop: insets.top + space.xl }]}>
      <PageDecor />
      <Image source={brandImages.leaf} style={styles.leaf} contentFit="contain" />
      <Image source={brandImages.wave} style={styles.wave} contentFit="cover" />

      <Image source={brandImages.logo} style={styles.logo} contentFit="contain" />
      <Text style={[type.h2, styles.center]}>{t('platform')}</Text>

      <View style={styles.features}>
        {features.map((feature, index) => (
          <View key={feature.icon} style={[styles.feature, index > 0 && styles.featureDivider]}>
            <Ionicons name={feature.icon} size={30} color={colors.primary} />
            <Text style={styles.featureLabel}>{feature.label}</Text>
          </View>
        ))}
      </View>

      <Image source={brandImages.lineup} style={styles.lineup} contentFit="contain" />

      <Text style={styles.tagline}>
        {t('tagline1')}
        {'\n'}
        <Text style={{ color: colors.primary, fontFamily: fonts.semibold }}>{t('tagline2')}</Text>
        {'\n'}
        {t('tagline3')}
      </Text>

      <View style={styles.progressTrack}>
        <Animated.View
          style={[styles.progressFill, { width: bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
        />
      </View>
      <ActivityIndicator color={colors.primary} style={{ marginTop: space.lg }} />
      <Text style={[type.h3, styles.center, { marginTop: space.sm }]}>{t('loading')}</Text>
      <Text style={[type.bodyMuted, styles.center]}>{t('preparing')}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.background, alignItems: 'center', zIndex: 100, elevation: 100 },
  center: { textAlign: 'center' },
  logo: { width: 200, height: 100, marginBottom: space.lg },
  features: { flexDirection: 'row', marginTop: space.xl, paddingHorizontal: gutter },
  feature: { flex: 1, alignItems: 'center', gap: space.sm, paddingHorizontal: 4 },
  featureDivider: { borderLeftWidth: 1, borderLeftColor: colors.border },
  featureLabel: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 15, color: colors.navy, textAlign: 'center' },
  lineup: { width: '100%', aspectRatio: 880 / 320, marginTop: space.lg },
  tagline: {
    fontFamily: fonts.regular,
    fontSize: 18,
    lineHeight: 25,
    color: colors.navy,
    textAlign: 'center',
    marginTop: space.md,
  },
  progressTrack: {
    width: '78%',
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    marginTop: space.xl,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: 3 },
  leaf: { position: 'absolute', left: 0, bottom: 150, width: 90, height: 180, opacity: 0.9 },
  wave: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 130 },
});
