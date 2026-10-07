import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Composer } from '@/components/assist/Composer';
import { TopicTile } from '@/components/assist/OptionCard';
import { useUnreadCount } from '@/components/domain';
import { Avatar, BrandHeader, Card, HeaderIcon, MenuRow, Screen, SectionHeader, brandImages } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/i18n';
import { assistantStrings } from '@/i18n/strings/assist';
import { api, errorMessage } from '@/lib/api';
import { initials } from '@/lib/format';
import { colors, fonts, gutter, radius, space, type } from '@/theme';

type Key = keyof typeof assistantStrings.en;

const QUESTIONS: Key[] = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10', 'q11', 'q12'];
const SHOWN = 4;

const TOPICS: { title: Key; subtitle: Key; prompt: Key; icon: ReactNode }[] = [
  { title: 'topicProduct', subtitle: 'topicProductSub', prompt: 'topicProductPrompt', icon: <Ionicons name="document-text-outline" size={28} color={colors.primary} /> },
  { title: 'topicTrouble', subtitle: 'topicTroubleSub', prompt: 'topicTroublePrompt', icon: <Ionicons name="build-outline" size={26} color={colors.primary} /> },
  { title: 'topicManuals', subtitle: 'topicManualsSub', prompt: 'topicManualsPrompt', icon: <Ionicons name="book-outline" size={26} color={colors.primary} /> },
  { title: 'topicMaintenance', subtitle: 'topicMaintenanceSub', prompt: 'topicMaintenancePrompt', icon: <Ionicons name="settings-outline" size={26} color={colors.primary} /> },
  { title: 'topicSustainability', subtitle: 'topicSustainabilitySub', prompt: 'topicSustainabilityPrompt', icon: <Ionicons name="leaf-outline" size={26} color={colors.primary} /> },
  { title: 'topicAnything', subtitle: 'topicAnythingSub', prompt: 'topicAnythingPrompt', icon: <Ionicons name="chatbubble-ellipses-outline" size={26} color={colors.primary} /> },
];

export default function AssistantHomeScreen() {
  const t = useT(assistantStrings);
  const { user } = useAuth();
  const unread = useUnreadCount();
  const queryClient = useQueryClient();
  const [input, setInput] = useState('');
  const [offset, setOffset] = useState(0);

  const shown = Array.from({ length: SHOWN }, (_, i) => QUESTIONS[(offset + i) % QUESTIONS.length]);

  const start = useMutation({
    mutationFn: (question: string) => api.createConversation({ title: question.slice(0, 80) }),
    onSuccess: (conversation, question) => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      setInput('');
      // The chat screen sends `send` once on mount, so the question isn't lost if it fails.
      router.push({ pathname: '/conversations/[id]', params: { id: conversation.id, send: question } });
    },
    onError: (e) => Alert.alert(t('startError'), errorMessage(e)),
  });

  const ask = (question: string) => {
    const trimmed = question.trim();
    if (trimmed && !start.isPending) start.mutate(trimmed);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        footer={<Composer value={input} onChangeText={setInput} onSend={() => ask(input)} busy={start.isPending} />}
        header={
          <View>
            <BrandHeader
              logoWidth={140}
              right={
                <>
                  <HeaderIcon
                    icon="notifications-outline"
                    label={t('notifications')}
                    badge={unread}
                    onPress={() => router.push('/notifications')}
                  />
                  <Avatar label={initials(user?.full_name)} onPress={() => router.navigate('/profile')} />
                </>
              }
            />
            <View style={styles.hero}>
              <View style={styles.heroText}>
                <Text style={type.display}>
                  {t('lead')} <Text style={{ color: colors.primary }}>{t('accent')}</Text>
                </Text>
                <Text style={[type.bodyMuted, { color: colors.text }]}>{t('description')}</Text>
                <Image source={brandImages.cleanEnergy} style={styles.script} contentFit="contain" />
              </View>
              <Image source={brandImages.lineup} style={styles.heroImage} contentFit="contain" />
            </View>
          </View>
        }>
        <Card style={styles.panel}>
          <View style={styles.greeting}>
            <View style={styles.bot}>
              <Image source={brandImages.bot} style={styles.botImage} contentFit="contain" />
            </View>
            <View style={styles.helloBubble}>
              <Text style={[type.h2, { fontSize: 18, lineHeight: 23 }]}>
                {t('hello')}
                {'\n'}
                <Text style={{ color: colors.primary }}>{t('name')}</Text>
              </Text>
              <Text style={[type.bodyMuted, { fontSize: 13, lineHeight: 18 }]}>{t('helloBody')}</Text>
            </View>
          </View>

          <Text style={type.h3}>{t('howHelp')}</Text>
          <View style={styles.grid}>
            {chunk(TOPICS, 2).map((row, index) => (
              <View key={index} style={styles.gridRow}>
                {row.map((topic) => (
                  <TopicTile
                    key={topic.title}
                    icon={topic.icon}
                    title={t(topic.title)}
                    subtitle={t(topic.subtitle)}
                    onPress={() => setInput(t(topic.prompt))}
                  />
                ))}
              </View>
            ))}
          </View>

          <SectionHeader
            title={t('suggested')}
            action={
              <Pressable
                onPress={() => setOffset((o) => (o + SHOWN) % QUESTIONS.length)}
                hitSlop={8}
                style={styles.refresh}
                accessibilityRole="button">
                <Ionicons name="refresh" size={18} color={colors.primary} />
                <Text style={styles.refreshText}>{t('refresh')}</Text>
              </Pressable>
            }
          />
          <View style={{ gap: space.sm }}>
            {shown.map((key) => (
              <Pressable
                key={key}
                onPress={() => ask(t(key))}
                disabled={start.isPending}
                accessibilityRole="button"
                style={({ pressed }) => [styles.question, pressed && { opacity: 0.7 }]}>
                <Text style={[type.body, { flex: 1, fontSize: 14 }]}>{t(key)}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.navy} />
              </Pressable>
            ))}
          </View>
        </Card>

        <MenuRow
          icon="time-outline"
          title={t('history')}
          subtitle={t('historyBody')}
          onPress={() => router.push('/conversations')}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: gutter, marginBottom: space.sm },
  heroText: { flex: 1.05, gap: space.sm, zIndex: 1 },
  heroImage: { flex: 1, aspectRatio: 1.1, marginRight: -gutter, marginLeft: -space.lg },
  script: { width: 150, height: 80, marginLeft: -6 },
  panel: { gap: space.lg, paddingHorizontal: space.md },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bot: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  botImage: { width: 84, height: 84 },
  helloBubble: {
    flex: 1,
    gap: 4,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.primaryTint,
  },
  grid: { gap: space.sm },
  gridRow: { flexDirection: 'row', gap: space.sm },
  refresh: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  refreshText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  question: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 46,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.field,
  },
});
