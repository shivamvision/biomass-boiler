import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AuthLayout, FormMessage } from '@/components/account/AuthLayout';
import { Button, Field, PageHeader } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useLanguage, useT } from '@/i18n';
import { authStrings } from '@/i18n/strings/account';
import { common } from '@/i18n/strings/common';
import { ApiError, api, errorMessage } from '@/lib/api';
import { colors, fonts, space, type } from '@/theme';

const RESEND_SECONDS = 60;

export default function ForgotPasswordScreen() {
  const t = useT(authStrings);
  const tc = useT(common);
  const { language } = useLanguage();
  const { login } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();

  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const describe = (e: unknown) => (e instanceof ApiError && e.isNetwork ? tc('networkError') : errorMessage(e, tc('genericError')));

  const sendCode = async () => {
    const address = email.trim();
    if (!address || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await api.forgotPassword(address, language);
      setSentMessage(response.detail);
      setStep('reset');
      setCooldown(RESEND_SECONDS);
    } catch (e) {
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  const codeValid = /^\d{6}$/.test(code.trim());
  const passwordValid = password.length >= 10;
  const matches = password === confirm;

  const reset = async () => {
    setShowErrors(true);
    if (!codeValid || !passwordValid || !matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword(email.trim(), code.trim(), password);
      setSuccess(t('resetDone'));
      // The reset revoked every session; signing in lets AuthGate take over.
      await login(email.trim(), password);
    } catch (e) {
      setSuccess(null);
      setError(describe(e));
    } finally {
      setBusy(false);
    }
  };

  const goBack = () => {
    if (step === 'reset') {
      setStep('email');
      setError(null);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/login');
  };

  return (
    <AuthLayout top={<PageHeader title={t('forgotTitle')} onBack={goBack} />}>
      <View style={{ gap: space.sm, marginTop: space.md }}>
        <Text style={type.display}>
          {t('forgotLead')} <Text style={{ color: colors.primary }}>{t('forgotAccent')}</Text>
        </Text>
        <Text style={[type.bodyMuted, { fontSize: 16 }]}>
          {step === 'email' ? t('forgotIntro') : t('codeIntro', { email: email.trim() })}
        </Text>
      </View>

      {step === 'email' ? (
        <>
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
            returnKeyType="send"
            onSubmitEditing={sendCode}
          />
          <FormMessage message={error} />
          <Button title={t('sendCode')} iconRight="arrow-forward" onPress={sendCode} loading={busy} disabled={!email.trim()} />
        </>
      ) : (
        <>
          <FormMessage message={sentMessage} tone="success" />
          <Field
            label={t('code')}
            icon="keypad-outline"
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
            placeholder={t('codePlaceholder')}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            style={styles.code}
            error={showErrors && !codeValid ? t('codeInvalid') : undefined}
          />
          <Field
            label={t('newPassword')}
            icon="lock-closed-outline"
            secure
            value={password}
            onChangeText={setPassword}
            placeholder={t('newPasswordPlaceholder')}
            autoComplete="new-password"
            textContentType="newPassword"
            error={(showErrors || password.length > 0) && !passwordValid ? t('tooShort') : undefined}
          />
          <Field
            label={t('confirmPassword')}
            icon="lock-closed-outline"
            secure
            value={confirm}
            onChangeText={setConfirm}
            placeholder={t('confirmPlaceholder')}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={reset}
            error={(showErrors || confirm.length > 0) && !matches ? t('mismatch') : undefined}
          />
          <FormMessage message={error} />
          <FormMessage message={success} tone="success" />
          <Button title={t('resetPassword')} iconRight="checkmark" onPress={reset} loading={busy} />
          <View style={styles.links}>
            <Pressable onPress={sendCode} disabled={cooldown > 0 || busy} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.link, (cooldown > 0 || busy) && { color: colors.subtle }]}>
                {cooldown > 0 ? t('resendIn', { seconds: cooldown }) : t('resend')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setStep('email');
                setCode('');
                setError(null);
              }}
              hitSlop={8}
              accessibilityRole="button">
              <Text style={styles.link}>{t('changeEmail')}</Text>
            </Pressable>
          </View>
        </>
      )}

      <Pressable onPress={() => router.replace('/login')} hitSlop={8} style={{ alignSelf: 'center' }} accessibilityRole="link">
        <Text style={styles.link}>{t('backToLogin')}</Text>
      </Pressable>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  code: { fontFamily: fonts.bold, fontSize: 22, letterSpacing: 8 },
  links: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.md },
  link: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
});
