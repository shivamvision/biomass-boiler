import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthLayout, FormMessage } from '@/components/account/AuthLayout';
import { brandImages, Button, Field } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/i18n';
import { authStrings } from '@/i18n/strings/account';
import { common } from '@/i18n/strings/common';
import { ApiError, api, errorMessage } from '@/lib/api';
import { colors, gutter, space, type } from '@/theme';

/** Forced first sign-in step for accounts created with a temporary password. */
export default function ChangePasswordScreen() {
  const t = useT(authStrings);
  const tc = useT(common);
  const { user, login, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const tooShort = next.length > 0 && next.length < 10;
  const mismatch = confirm.length > 0 && next !== confirm;
  const canSubmit = Boolean(current) && next.length >= 10 && next === confirm && !saving;

  const submit = async () => {
    if (!canSubmit || !user) return;
    setSaving(true);
    setError(null);
    try {
      await api.changePassword(current, next);
      // Changing the password revokes every session, so sign straight back in.
      await login(user.email, next);
    } catch (e) {
      setError(e instanceof ApiError && e.isNetwork ? tc('networkError') : errorMessage(e, t('changeFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthLayout
      top={<Image source={brandImages.logo} style={styles.logo} contentFit="contain" accessibilityLabel="HERZ Energia" />}>
      <View style={{ gap: space.sm }}>
        <Text style={type.display}>
          {t('changeLead')} <Text style={{ color: colors.primary }}>{t('changeAccent')}</Text>
        </Text>
        <Text style={[type.bodyMuted, { fontSize: 16 }]}>{t('changeIntro')}</Text>
      </View>
      <Field
        label={t('currentPassword')}
        icon="lock-closed-outline"
        secure
        value={current}
        onChangeText={setCurrent}
        placeholder={t('currentPlaceholder')}
        autoComplete="current-password"
      />
      <Field
        label={t('newPassword')}
        icon="lock-closed-outline"
        secure
        value={next}
        onChangeText={setNext}
        placeholder={t('newPasswordPlaceholder')}
        autoComplete="new-password"
        error={tooShort ? t('tooShort') : undefined}
      />
      <Field
        label={t('confirmPassword')}
        icon="lock-closed-outline"
        secure
        value={confirm}
        onChangeText={setConfirm}
        placeholder={t('confirmPlaceholder')}
        autoComplete="new-password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={mismatch ? t('mismatch') : undefined}
      />
      <FormMessage message={error} />
      <Button title={t('updatePassword')} iconRight="arrow-forward" onPress={submit} loading={saving} disabled={!canSubmit} />
      <Button title={t('signOut')} variant="ghost" onPress={logout} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  logo: { width: 150, height: 75, marginLeft: gutter, marginTop: space.lg, marginBottom: space.lg },
});
