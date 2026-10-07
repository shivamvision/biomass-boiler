import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, EmptyState, LoadingState, PageHeader, Screen } from '@/components/ui';
import { useT } from '@/i18n';
import { catalogue } from '@/i18n/strings/catalogue';
import { colors, fonts, gutter, radius, space } from '@/theme';

/** Scan the QR code or barcode on a boiler's rating plate, then search for it. */
export default function ScanScreen() {
  const t = useT(catalogue);
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const handled = useRef(false);

  const onScanned = ({ data }: BarcodeScanningResult) => {
    const value = data?.trim();
    if (!value || handled.current) return;
    handled.current = true;
    router.replace({ pathname: '/search', params: { q: value.slice(0, 500) } });
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!permission) {
    return (
      <Screen header={<PageHeader title={t('scanTitle')} />}>
        <LoadingState />
      </Screen>
    );
  }

  if (!permission.granted) {
    return (
      <Screen header={<PageHeader title={t('scanTitle')} />}>
        <EmptyState
          icon="camera-outline"
          title={t('scanPermissionTitle')}
          description={permission.canAskAgain ? t('scanPermissionBody') : t('scanSettings')}
          action={
            permission.canAskAgain ? (
              <Button title={t('scanAllow')} icon="camera-outline" onPress={() => requestPermission()} />
            ) : (
              <Button title={t('scanAllow')} icon="settings-outline" variant="soft" onPress={() => Linking.openSettings()} />
            )
          }
        />
      </Screen>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128', 'code39', 'ean13', 'datamatrix', 'pdf417'] }}
        onBarcodeScanned={onScanned}
      />

      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <Pressable onPress={close} hitSlop={12} style={styles.roundButton} accessibilityRole="button" accessibilityLabel={t('close')}>
          <Ionicons name="close" size={26} color={colors.white} />
        </Pressable>
        <Text style={styles.title}>{t('scanTitle')}</Text>
        <Pressable
          onPress={() => setTorch((on) => !on)}
          hitSlop={12}
          style={[styles.roundButton, torch && { backgroundColor: colors.primary }]}
          accessibilityRole="button"
          accessibilityLabel={t('torch')}
          accessibilityState={{ selected: torch }}>
          <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={22} color={colors.white} />
        </Pressable>
      </View>

      <View pointerEvents="none" style={styles.frameWrap}>
        <View style={styles.frame}>
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
        </View>
        <Text style={styles.hint}>{t('scanHint')}</Text>
      </View>
    </View>
  );
}

const CORNER = 34;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
  },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: fonts.semibold, fontSize: 17, color: colors.white },
  frameWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: space.xl },
  frame: { width: 260, height: 260 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.white },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: radius.md },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: radius.md },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: radius.md },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: radius.md },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.white,
    textAlign: 'center',
    paddingHorizontal: space.xxl,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 6,
  },
});
