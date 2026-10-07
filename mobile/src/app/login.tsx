import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthLayout, FormMessage } from '@/components/account/AuthLayout';
import { LanguageButton } from '@/components/account/LanguagePicker';
import { brandImages, Button, Field } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/i18n';
import { authStrings } from '@/i18n/strings/account';
import { common } from '@/i18n/strings/common';
import { API_ORIGIN, ApiError, errorMessage } from '@/lib/api';
import { colors, fonts, gutter, space, type } from '@/theme';

export default function LoginScreen() {
  const t = useT(authStrings);
  const tc = useT(common);
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = email.trim().length > 0 && password.length > 0 && !submitting;

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await login(email, password);
      // AuthGate routes onward (app, or the forced password change).
    } catch (e) {
      setError(e instanceof ApiError && e.isNetwork ? tc('networkError') : errorMessage(e, t('loginFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      top={
        <View>
          <View style={styles.topBar}>
            <LanguageButton/>
          </View>
          <View style={styles.brand}>
            <Image source={brandImages.logo} style={styles.logo} contentFit="contain" accessibilityLabel="HERZ Energia" />
            <Text style={styles.platform}>
              {t('platformLine1')}
              {'\n'}
              <Text style={{ color: colors.primary }}>{t('platformLine2')}</Text>
            </Text>
          </View>
          <Image source={brandImages.lineup} style={styles.lineup} contentFit="contain" />
        </View>
      }>
      <View style={{ gap: 4 }}>
        <Text style={[type.display, { fontSize: 26 }]}>
          {t('welcome')}
          {t('back') ? ' ' : ''}
          <Text style={{ color: colors.primary }}>{t('back')}</Text>
        </Text>
        <Text style={[type.bodyMuted, { fontSize: 14 }]}>{t('signInSubtitle')}</Text>
      </View>

      <View style={{ gap: space.md }}>
        <Field
          icon="mail-outline"
          value={email}
          onChangeText={setEmail}
          placeholder={t('emailPlaceholder')}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
          style={{ fontSize: 12 }}
        />
        <Field
          icon="lock-closed-outline"
          secure
          value={password}
          onChangeText={setPassword}
          placeholder={t('passwordPlaceholder')}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          style={{ fontSize: 12 }}
        />
        <Pressable
          onPress={() => router.push({ pathname: '/forgot-password', params: email.trim() ? { email: email.trim() } : {} })}
          hitSlop={8}
          style={{ alignSelf: 'flex-end' }}
          accessibilityRole="link">
          <Text style={styles.link}>{t('forgot')}</Text>
        </Pressable>
      </View>

      <FormMessage message={error} />

      <Button title={t('login')} iconRight="arrow-forward" onPress={submit} loading={submitting} disabled={!canSubmit} />

      <View style={styles.footer}>
        <View style={styles.secure}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
          <Text style={type.small}>{t('secure')}</Text>
        </View>
        <Text style={[type.small, styles.center]}>
          {t('copyright', { year: new Date().getFullYear() }).split('HERZ ENERGIA')[0]}
          <Text style={{ color: colors.primary }}>HERZ ENERGIA</Text>
          {t('copyright', { year: new Date().getFullYear() }).split('HERZ ENERGIA')[1]}
        </Text>
        <Text style={[type.small, styles.center]}>
          {t('version', { version: Constants.expoConfig?.version ?? '1.0.0' })}
        </Text>
        <Pressable onPress={() => router.push('/support')} hitSlop={8} accessibilityRole="link">
          <Text style={styles.link}>{t('help')}</Text>
        </Pressable>
        {__DEV__ ? <Text style={[type.small, styles.center, { fontSize: 11 }]}>{t('server', { origin: API_ORIGIN })}</Text> : null}
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: gutter, paddingTop: space.sm },
  brand: { paddingHorizontal: gutter, gap: space.md },
  logo: { width: 130, height: 75, marginLeft: -4 },
  platform: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.navy },
  lineup: { width: '100%', aspectRatio: 880 / 320, marginVertical: space.sm },
  link: { fontFamily: fonts.semibold, fontSize: 12, color: colors.primary },
  footer: { alignItems: 'center', gap: 6, marginTop: space.sm },
  secure: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  center: { textAlign: 'center' },
});
