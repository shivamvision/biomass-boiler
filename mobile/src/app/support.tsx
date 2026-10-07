import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';

import { brandImages, Card, EmptyState, ErrorState, LoadingState, MenuRow, PageHeader, Screen, type IconName } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/i18n';
import { supportStrings } from '@/i18n/strings/account';
import { api, errorMessage } from '@/lib/api';
import { colors, space, type } from '@/theme';

/** Help & Support. Public: reachable from the login screen too. */
export default function SupportScreen() {
  const t = useT(supportStrings);
  const { user } = useAuth();
  const support = useQuery({ queryKey: ['support'], queryFn: api.support, staleTime: 5 * 60_000 });

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(user ? '/' : '/login');
  };

  const open = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('', t('cantOpen'));
    }
  };

  const info = support.data;
  const rows: { icon: IconName; title: string; value: string; url: string }[] = [];
  if (info) {
    if (info.phone) rows.push({ icon: 'call-outline', title: t('phone'), value: info.phone, url: `tel:${info.phone.replace(/[^\d+]/g, '')}` });
    if (info.emergency_phone)
      rows.push({
        icon: 'alert-circle-outline',
        title: t('emergency'),
        value: info.emergency_phone,
        url: `tel:${info.emergency_phone.replace(/[^\d+]/g, '')}`,
      });
    if (info.whatsapp)
      rows.push({ icon: 'logo-whatsapp', title: t('whatsapp'), value: info.whatsapp, url: `https://wa.me/${info.whatsapp.replace(/\D/g, '')}` });
    if (info.email) rows.push({ icon: 'mail-outline', title: t('email'), value: info.email, url: `mailto:${info.email}` });
    if (info.website) {
      const website = /^https?:\/\//i.test(info.website) ? info.website : `https://${info.website}`;
      rows.push({ icon: 'globe-outline', title: t('website'), value: info.website, url: website });
    }
    if (info.address)
      rows.push({
        icon: 'location-outline',
        title: t('address'),
        value: info.address,
        url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(info.address)}`,
      });
  }
  const hasContent = Boolean(info && (rows.length || info.message || info.hours));

  return (
    <Screen
      header={<PageHeader title={t('title')} onBack={back} />}
      refreshing={support.isRefetching}
      onRefresh={() => support.refetch()}>
      <View style={styles.hero}>
        <View style={{ flex: 1, gap: space.sm }}>
          <Text style={type.display}>
            {t('lead')}
            {'\n'}
            <Text style={{ color: colors.primary }}>{t('accent')}</Text>
          </Text>
          <Text style={type.bodyMuted}>{info?.company_name ? `${info.company_name} · ${t('intro')}` : t('intro')}</Text>
        </View>
        <Image source={brandImages.bot} style={styles.bot} contentFit="contain" />
      </View>

      {support.isLoading ? (
        <LoadingState />
      ) : !info ? (
        <ErrorState message={errorMessage(support.error)} onRetry={() => support.refetch()} />
      ) : !hasContent ? (
        <EmptyState icon="help-buoy-outline" title={t('empty')} description={t('emptyHint')} />
      ) : (
        <>
          {info.message ? (
            <Card tint>
              <Text style={type.body}>{info.message}</Text>
            </Card>
          ) : null}
          <View style={{ gap: space.sm }}>
            {rows.map((row) => (
              <MenuRow key={row.title} icon={row.icon} title={row.title} subtitle={row.value} onPress={() => open(row.url)} />
            ))}
            {info.hours ? <MenuRow icon="time-outline" title={t('hours')} subtitle={info.hours} /> : null}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bot: { width: 110, height: 110 },
});
