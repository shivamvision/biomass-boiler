import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { DocumentCard } from '@/components/domain';
import { Button, Card, EmptyState, PageHeader, Screen } from '@/components/ui';
import { useT } from '@/i18n';
import { catalogue } from '@/i18n/strings/catalogue';
import { formatBytes, useFormat } from '@/lib/format';
import { removeAllOffline, removeOffline, useOfflineLibrary } from '@/lib/offline';
import { colors, fonts, space, type } from '@/theme';

export default function OfflineLibraryScreen() {
  const t = useT(catalogue);
  const f = useFormat();
  const library = useOfflineLibrary();
  const saved = Object.values(library).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const totalBytes = saved.reduce((sum, s) => sum + s.document.size_bytes, 0);

  return (
    <Screen header={<PageHeader title={t('offlineHeader')} />}>
      {saved.length === 0 ? (
        <EmptyState
          icon="cloud-download-outline"
          title={t('offlineEmpty')}
          description={t('offlineEmptyHint')}
          action={<Button title={t('browseDocuments')} variant="soft" compact onPress={() => router.navigate('/documents')} />}
        />
      ) : (
        <>
          <Card tint style={styles.summary}>
            <View style={styles.summaryIcon}>
              <Ionicons name="phone-portrait-outline" size={26} color={colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.h3}>
                {saved.length === 1 ? t('offlineSummaryOne') : t('offlineSummary', { n: saved.length })}
              </Text>
              <Text style={type.bodyMuted}>{t('offlineSize', { size: formatBytes(totalBytes) })}</Text>
            </View>
          </Card>

          <View style={{ gap: space.md }}>
            {saved.map(({ document, savedAt }) => (
              <View key={document.id} style={{ gap: 6 }}>
                <DocumentCard document={document} />
                <View style={styles.meta}>
                  <Text style={type.small}>{t('savedWhen', { when: f.relative(savedAt) })}</Text>
                  <Pressable onPress={() => removeOffline(document.id)} hitSlop={8} accessibilityRole="button">
                    <Text style={styles.remove}>{f.t('remove')}</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>

          <Button
            title={t('removeAll')}
            icon="trash-outline"
            variant="danger"
            onPress={() =>
              Alert.alert(t('removeAllTitle'), t('removeAllBody'), [
                { text: f.t('cancel'), style: 'cancel' },
                { text: f.t('remove'), style: 'destructive', onPress: () => removeAllOffline() },
              ])
            }
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  summaryIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xs },
  remove: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },
});
