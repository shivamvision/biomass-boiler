import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { DocumentMiniCard, IssueRow, useUnreadCount } from '@/components/domain';
import {
  BrandHeader,
  Button,
  Card,
  HeaderIcon,
  IconTile,
  Screen,
  SearchBar,
  SectionHeader,
  brandImages,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useOnline } from '@/hooks/useOnline';
import { defineStrings, useT } from '@/i18n';
import { api } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { colors, gutter, radius, space, type } from '@/theme';

const strings = defineStrings({
  en: {
    morning: 'Good morning, {name}',
    afternoon: 'Good afternoon, {name}',
    evening: 'Good evening, {name}',
    welcome: 'Welcome',
    back: 'back!',
    help: 'How can we help you today?',
    search: 'Quick search for manuals, error codes, models...',
    quickAccess: 'Quick Access',
    askAi: 'Ask AI\nAssistant',
    browseDocs: 'Browse\nDocumentation',
    browseModels: 'Browse\nBoiler Models',
    startDiagnose: 'Start\nDiagnose',
    offlineLibrary: 'Offline\nLibrary',
    myIssues: 'My\nIssues',
    favorites: 'My\nFavorites',
    addIssueTitle: 'Add the Issue to the Main System',
    addIssueBody: 'Report an issue, error or fault to create a service case and get support from HERZ technical team.',
    addIssueButton: 'Add Issue / Create Case',
    recentManuals: 'Recently Viewed Manuals',
    noRecent: 'Manuals you open will appear here.',
    recentActivity: 'Recent Activity',
    noActivity: 'No cases yet. Report a fault to create one.',
    online: 'You are online',
    onlineBody: 'All systems operational',
    offline: 'You are offline',
    offlineBody: 'Saved manuals are still available',
    sync: 'Sync Now',
    notifications: 'Notifications',
  },
  it: {
    morning: 'Buongiorno, {name}',
    afternoon: 'Buon pomeriggio, {name}',
    evening: 'Buonasera, {name}',
    welcome: 'Bentornato',
    back: 'in HERZ!',
    help: 'Come possiamo aiutarti oggi?',
    search: 'Cerca manuali, codici errore, modelli...',
    quickAccess: 'Accesso rapido',
    askAi: 'Chiedi\nall’AI',
    browseDocs: 'Sfoglia\ndocumenti',
    browseModels: 'Modelli\ncaldaie',
    startDiagnose: 'Avvia\ndiagnosi',
    offlineLibrary: 'Libreria\noffline',
    myIssues: 'Le mie\nsegnalazioni',
    favorites: 'I miei\npreferiti',
    addIssueTitle: 'Segnala un problema al sistema',
    addIssueBody: 'Segnala un problema, un errore o un guasto per aprire un caso di assistenza con il team tecnico HERZ.',
    addIssueButton: 'Segnala / Apri un caso',
    recentManuals: 'Manuali visti di recente',
    noRecent: 'I manuali che apri compariranno qui.',
    recentActivity: 'Attività recente',
    noActivity: 'Nessun caso. Segnala un guasto per crearne uno.',
    online: 'Sei online',
    onlineBody: 'Tutti i sistemi operativi',
    offline: 'Sei offline',
    offlineBody: 'I manuali salvati restano disponibili',
    sync: 'Sincronizza',
    notifications: 'Notifiche',
  },
});

function greetingKey(): 'morning' | 'afternoon' | 'evening' {
  const hour = new Date().getHours();
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
}

export default function HomeScreen() {
  const t = useT(strings);
  const f = useFormat();
  const { user } = useAuth();
  const online = useOnline();
  const unread = useUnreadCount();
  const queryClient = useQueryClient();
  const [syncing, setSyncing] = useState(false);

  const recent = useQuery({ queryKey: ['recently-viewed'], queryFn: () => api.recentlyViewed(10) });
  const activity = useQuery({
    queryKey: ['issues', 'recent-activity'],
    queryFn: () => api.listIssues({ page_size: 3 }),
  });

  const sync = async () => {
    setSyncing(true);
    try {
      await queryClient.refetchQueries({ type: 'active' });
      await queryClient.invalidateQueries();
    } finally {
      setSyncing(false);
    }
  };

  const firstName = user?.full_name.split(' ')[0] ?? '';
  const tiles = [
    { key: 'ai', label: t('askAi'), icon: <MaterialCommunityIcons name="robot-outline" size={30} color={colors.primary} />, onPress: () => router.push('/assistant') },
    { key: 'docs', label: t('browseDocs'), icon: <Ionicons name="book-outline" size={28} color={colors.primary} />, onPress: () => router.navigate('/documents') },
    { key: 'models', label: t('browseModels'), icon: <MaterialCommunityIcons name="water-boiler" size={30} color={colors.primary} />, onPress: () => router.push('/models') },
    { key: 'diagnose', label: t('startDiagnose'), icon: <MaterialCommunityIcons name="stethoscope" size={30} color={colors.primary} />, onPress: () => router.navigate('/diagnose') },
    { key: 'offline', label: t('offlineLibrary'), icon: <Ionicons name="cloud-download-outline" size={28} color={colors.primary} />, onPress: () => router.push('/offline') },
    { key: 'issues', label: t('myIssues'), icon: <Ionicons name="clipboard-outline" size={28} color={colors.primary} />, onPress: () => router.push('/issues') },
    { key: 'favorites', label: t('favorites'), icon: <Ionicons name="heart-outline" size={28} color={colors.primary} />, onPress: () => router.push('/favorites') },
  ];

  return (
    <Screen
      refreshing={recent.isRefetching || activity.isRefetching}
      onRefresh={() => {
        recent.refetch();
        activity.refetch();
      }}
      header={
        <View>
          <Image source={brandImages.heroForest} style={styles.heroImage} contentFit="cover" />
          <BrandHeader
            logoWidth={140}
            right={
              <HeaderIcon icon="notifications-outline" label={t('notifications')} badge={unread} onPress={() => router.push('/notifications')} />
            }
          />
          <View style={styles.greeting}>
            <Text style={[type.bodyMuted, { fontSize: 17, color: colors.text }]}>
              {t(greetingKey(), { name: firstName })} 👋
            </Text>
            <Text style={[type.display, { fontSize: 26 }]}>
              {t('welcome')}
              {t('back') ? ' ' : ''}
              <Text style={{ color: colors.primary }}>{t('back')}</Text>
            </Text>
            <Text style={[type.bodyMuted, { fontSize: 16, color: colors.text }]}>{t('help')}</Text>
          </View>
        </View>
      }>
      <SearchBar placeholder={t('search')} onPress={() => router.push('/search')} onScan={() => router.push('/scan')} />

      <SectionHeader title={t('quickAccess')} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -gutter }}
        contentContainerStyle={{ paddingHorizontal: gutter - 6 }}>
        {tiles.map((tile, index) => (
          <View key={tile.key} style={[styles.tileCell, index > 0 && styles.tileDivider]}>
            <IconTile label={tile.label} renderIcon={tile.icon} onPress={tile.onPress} />
          </View>
        ))}
      </ScrollView>

      <Card tint style={{ gap: space.md }} onPress={() => router.navigate('/add-issue')}>
        <View style={styles.addIssueRow}>
          <View style={styles.addIssueIcon}>
            <MaterialCommunityIcons name="clipboard-alert-outline" size={40} color={colors.primary} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={type.h3}>{t('addIssueTitle')}</Text>
            <Text style={type.bodyMuted}>{t('addIssueBody')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color={colors.navy} />
        </View>
        <Button title={t('addIssueButton')} iconRight="add-circle-outline" onPress={() => router.navigate('/add-issue')} />
      </Card>

      <Card style={{ paddingHorizontal: 0 }}>
        <View style={styles.cardHead}>
          <SectionHeader title={t('recentManuals')} onViewAll={() => router.push('/recent')} />
        </View>
        <View style={styles.divider} />
        {recent.data?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}>
            {recent.data.map((item, index) => (
              <View key={item.document.id} style={[{ flexDirection: 'row' }, index > 0 && styles.miniDivider]}>
                <DocumentMiniCard document={item.document} caption={f.t('viewed', { when: f.relative(item.viewed_at) })} />
              </View>
            ))}
          </ScrollView>
        ) : (
          <Text style={[type.bodyMuted, { paddingHorizontal: space.lg }]}>{recent.isLoading ? f.t('loading') : t('noRecent')}</Text>
        )}
      </Card>

      <Card style={{ paddingHorizontal: 0 }}>
        <View style={styles.cardHead}>
          <SectionHeader title={t('recentActivity')} onViewAll={() => router.push('/issues')} />
        </View>
        <View style={styles.divider} />
        <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
          {activity.data?.items.length ? (
            activity.data.items.map((issue) => <IssueRow key={issue.id} issue={issue} />)
          ) : (
            <Text style={type.bodyMuted}>{activity.isLoading ? f.t('loading') : t('noActivity')}</Text>
          )}
        </View>
      </Card>

      <Card tint style={styles.statusCard}>
        <MaterialCommunityIcons
          name={online ? 'cloud-check-outline' : 'cloud-off-outline'}
          size={40}
          color={online ? colors.primary : colors.warning}
        />
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>{online ? t('online') : t('offline')}</Text>
          <Text style={type.bodyMuted}>{online ? t('onlineBody') : t('offlineBody')}</Text>
        </View>
        <Button
          title={t('sync')}
          icon="sync-outline"
          variant="soft"
          compact
          loading={syncing}
          disabled={!online}
          onPress={sync}
          style={{ borderRadius: radius.pill, backgroundColor: '#DDF0E5' }}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroImage: { position: 'absolute', right: 0, top: 18, width: '62%', aspectRatio: 488 / 290 },
  greeting: { paddingHorizontal: gutter, paddingTop: space.md, paddingBottom: space.xl, gap: 4, maxWidth: '72%' },
  tileCell: { paddingHorizontal: 6 },
  tileDivider: { borderLeftWidth: 1, borderLeftColor: colors.divider },
  addIssueRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  addIssueIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHead: { paddingHorizontal: space.lg },
  divider: { height: 1, backgroundColor: colors.divider, marginVertical: space.xs },
  miniDivider: { borderLeftWidth: 1, borderLeftColor: colors.divider, paddingLeft: space.md },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
