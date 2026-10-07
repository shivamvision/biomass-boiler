import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/components/ui';
import { useT } from '@/i18n';
import { common } from '@/i18n/strings/common';
import { colors, fonts } from '@/theme';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

type TabKey ='tabHome' | 'tabDiagnose' | 'tabAddIssue' | 'tabDocuments' | 'tabProfile';

const TABS: Record<string, { label: TabKey; icon: IconName; activeIcon: IconName }> = {
  index: { label: 'tabHome', icon: 'home-outline', activeIcon: 'home' },
  diagnose: { label: 'tabDiagnose', icon: 'pulse-outline', activeIcon: 'pulse' },
  'add-issue': { label: 'tabAddIssue', icon: 'add', activeIcon: 'add' },
  documents: { label: 'tabDocuments', icon: 'document-text-outline', activeIcon: 'document-text' },
  profile: { label: 'tabProfile', icon: 'person-outline', activeIcon: 'person' },
};

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="diagnose" />
      <Tabs.Screen name="add-issue" />
      <Tabs.Screen name="documents" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

/** Design bottom bar: four tabs around a raised green "Add Issue" button. */
function TabBar({ state, navigation }: BottomTabBarProps) {
  const t = useT(common);
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const focused = state.index === index;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };

        if (route.name === 'add-issue') {
          return (
            <Pressable key={route.key} onPress={onPress} style={styles.item} accessibilityRole="button" accessibilityState={{ selected: focused }}>
              <View style={styles.fab}>
                <Ionicons name="add" size={36} color={colors.white} />
              </View>
              <Text style={[styles.label, focused && styles.labelActive]}>{t(tab.label)}</Text>
            </Pressable>
          );
        }

        return (
          <Pressable key={route.key} onPress={onPress} style={styles.item} accessibilityRole="button" accessibilityState={{ selected: focused }}>
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Ionicons name={focused ? tab.activeIcon : tab.icon} size={26} color={focused ? colors.primary : colors.navy} />
            </View>
            <Text style={[styles.label, focused && styles.labelActive]}>{t(tab.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: 6,
    shadowColor: '#0B1B4A',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -3 },
    elevation: 12,
  },
  item: { flex: 1, alignItems: 'center', gap: 2 },
  iconWrap: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  iconWrapActive: { backgroundColor: colors.primarySoft },
  fab: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -28,
    borderWidth: 4,
    borderColor: colors.white,
    shadowColor: colors.primary,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  label: { fontFamily: fonts.medium, fontSize: 12, color: colors.navy },
  labelActive: { color: colors.primary, fontFamily: fonts.semibold },
});
