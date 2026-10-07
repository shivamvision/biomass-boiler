import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Text } from 'react-native';

import { FormMessage } from '@/components/account/AuthLayout';
import { Button, Card, Field, PageHeader, Screen } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { authStrings, profileStrings } from '@/i18n/strings/account';
import { common } from '@/i18n/strings/common';
import { ApiError, api, errorMessage } from '@/lib/api';
import { type } from '@/theme';

export default function SecurityScreen() {
  const t = useT(profileStrings);
  const ta = useT(authStrings);
  const tc = useT(common);
  const online = useOnline();
  const { user, login, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'success' } | null>(null);
  const [saving, setSaving] = useState(false);

  const tooShort = next.length > 0 && next.length < 10;
  const mismatch = confirm.length > 0 && next !== confirm;
  const canSubmit = Boolean(current) && next.length >= 10 && next === confirm && !saving && online;

  const submit = async () => {
    if (!canSubmit || !user) return;
    setSaving(true);
    setMessage(null);
    try {
      await api.changePassword(current, next);
      // Every session was revoked, including this one: sign back in.
      await login(user.email, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setMessage({ text: t('passwordUpdated'), tone: 'success' });
    } catch (e) {
      setMessage({
        text: e instanceof ApiError && e.isNetwork ? tc('networkError') : errorMessage(e, ta('changeFailed')),
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmLogout = () =>
    Alert.alert(t('logoutTitle'), t('logoutBody'), [
      { text: tc('cancel'), style: 'cancel' },
      { text: t('logout'), style: 'destructive', onPress: () => logout() },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<PageHeader title={t('security')} />}>
        {user ? <Text style={type.bodyMuted}>{t('accountEmail', { email: user.email })}</Text> : null}
        <Card style={{ gap: 14 }}>
          <Text style={type.h3}>{t('changePassword')}</Text>
          <Text style={type.bodyMuted}>{t('changePasswordSub')}</Text>
          <Field
            label={ta('currentPassword')}
            icon="lock-closed-outline"
            secure
            value={current}
            onChangeText={setCurrent}
            autoComplete="current-password"
          />
          <Field
            label={ta('newPassword')}
            icon="lock-closed-outline"
            secure
            value={next}
            onChangeText={setNext}
            placeholder={ta('newPasswordPlaceholder')}
            autoComplete="new-password"
            error={tooShort ? ta('tooShort') : undefined}
          />
          <Field
            label={ta('confirmPassword')}
            icon="lock-closed-outline"
            secure
            value={confirm}
            onChangeText={setConfirm}
            autoComplete="new-password"
            error={mismatch ? ta('mismatch') : undefined}
          />
          <FormMessage message={message?.text} tone={message?.tone} />
          <Button title={ta('updatePassword')} icon="checkmark" onPress={submit} loading={saving} disabled={!canSubmit} />
        </Card>
        <Button title={t('logout')} icon="log-out-outline" variant="danger" onPress={confirmLogout} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
