import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { languageLabel, LanguageSheet } from '@/components/account/LanguagePicker';
import { useUnreadCount } from '@/components/domain';
import { Avatar, Badge, brandImages, Button, HeaderIcon, MenuRow, Screen, type IconName } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useLanguage, useT } from '@/i18n';
import { profileStrings } from '@/i18n/strings/account';
import { common } from '@/i18n/strings/common';
import { initials } from '@/lib/format';
import { useOfflineLibrary } from '@/lib/offline';
import { colors, gutter, radius, space, type } from '@/theme';

export default function ProfileScreen() {
  const t = useT(profileStrings);
  const tc = useT(common);
  const { user, logout } = useAuth();
  const { language } = useLanguage();
  const unread = useUnreadCount();
  const savedCount = Object.keys(useOfflineLibrary()).length;
  const [languageOpen, setLanguageOpen] = useState(false);

  if (!user) return null;

  const confirmLogout = () =>
    Alert.alert(t('logoutTitle'), t('logoutBody'), [
      { text: tc('cancel'), style: 'cancel' },
      { text: t('logout'), style: 'destructive', onPress: () => logout() },
    ]);

  const rows: { icon: IconName; title: string; subtitle: string; href: Parameters<typeof router.push>[0]; count?: number }[] = [
    { icon: 'person-outline', title: t('personal'), subtitle: t('personalSub'), href: '/profile/personal' },
    { icon: 'location-outline', title: t('address'), subtitle: t('addressSub'), href: '/profile/address' },
    { icon: 'flame-outline', title: t('boilers'), subtitle: t('boilersSub'), href: '/profile/boilers' },
    { icon: 'document-text-outline', title: t('documents'), subtitle: t('documentsSub'), href: '/offline', count: savedCount },
    { icon: 'heart-outline', title: t('favorites'), subtitle: t('favoritesSub'), href: '/favorites' },
    { icon: 'clipboard-outline', title: t('issues'), subtitle: t('issuesSub'), href: '/issues' },
    { icon: 'chatbubbles-outline', title: t('conversations'), subtitle: t('conversationsSub'), href: '/conversations' },
    { icon: 'notifications-outline', title: t('notifications'), subtitle: t('notificationsSub'), href: '/profile/notifications' },
    { icon: 'shield-checkmark-outline', title: t('security'), subtitle: t('securitySub'), href: '/profile/security' },
    { icon: 'help-circle-outline', title: t('support'), subtitle: t('supportSub'), href: '/support' },
  ];

  return (
    <Screen
      header={
        <View>
          <View style={styles.titleRow}>
            <Text style={type.h1}>{t('title')}</Text>
            <View style={styles.titleActions}>
              <HeaderIcon icon="notifications-outline" label={t('notifications')} badge={unread} onPress={() => router.push('/notifications')} />
              <HeaderIcon icon="settings-outline" label={t('settings')} onPress={() => router.push('/profile/security')} />
            </View>
          </View>
          <View style={styles.hero}>
            <View style={styles.heroText}>
              <Image source={brandImages.logo} style={styles.logo} contentFit="contain" accessibilityLabel="HERZ Energia" />
              <Image source={brandImages.cleanEnergy} style={styles.cleanEnergy} contentFit="contain" />
            </View>
            <Image source={brandImages.lineup} style={styles.lineup} contentFit="contain" />
          </View>
        </View>
      }>
      <Pressable
        onPress={() => router.push('/profile/personal')}
        accessibilityRole="button"
        style={({ pressed }) => [styles.userCard, pressed && { opacity: 0.85 }]}>
        <View>
          <Avatar label={initials(user.full_name)} size={84} />
          <View style={styles.editBadge}>
            <Ionicons name="pencil" size={14} color={colors.white} />
          </View>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={type.h2} numberOfLines={1}>
            {user.full_name}
          </Text>
          <Text style={[type.bodyMuted, { color: colors.text }]} numberOfLines={1}>
            {user.email}
          </Text>
          <Badge
            label={tc(user.role === 'admin' ? 'role_admin' : 'role_user')}
            tone={{ fg: colors.primary, bg: colors.primarySoft }}
            icon="person-outline"
          />
        </View>
        <Ionicons name="chevron-forward" size={22} color={colors.navy} />
      </Pressable>

      <View style={{ gap: space.sm }}>
        {rows.map((row) => (
          <MenuRow
            key={row.title}
            icon={row.icon}
            title={row.title}
            subtitle={row.subtitle}
            onPress={() => router.push(row.href)}
            right={
              row.count ? (
                <View style={styles.rowRight}>
                  <Badge label={String(row.count)} tone={{ fg: colors.primary, bg: colors.primarySoft }} />
                  <Ionicons name="chevron-forward" size={22} color={colors.navy} />
                </View>
              ) : undefined
            }
          />
        ))}
        <MenuRow
          icon="globe-outline"
          title={t('language')}
          subtitle={languageLabel(language)}
          onPress={() => setLanguageOpen(true)}
        />
      </View>

      <Button title={t('logout')} icon="log-out-outline" variant="danger" onPress={confirmLogout} />

      <LanguageSheet visible={languageOpen} onClose={() => setLanguageOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    paddingTop: space.md,
  },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  hero: { flexDirection: 'row', alignItems: 'center', paddingLeft: gutter, marginBottom: space.md },
  heroText: { flex: 0.9, gap: space.sm },
  logo: { width: 140, height: 70 },
  cleanEnergy: { width: 150, height: 81 },
  lineup: { flex: 1, aspectRatio: 1.35 },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#E0EFE6',
    backgroundColor: colors.primaryTint,
  },
  editBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
