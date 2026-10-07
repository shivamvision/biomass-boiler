import { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';

import { FormMessage } from '@/components/account/AuthLayout';
import { Button, Card, Field, PageHeader, Screen } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useOnline } from '@/hooks/useOnline';
import { useT } from '@/i18n';
import { profileStrings } from '@/i18n/strings/account';
import { common } from '@/i18n/strings/common';
import { ApiError, api, errorMessage } from '@/lib/api';
import type { ProfileFields, User } from '@/types';

type EditableKey = keyof ProfileFields | 'full_name';

export interface ProfileFieldSpec {
  key: EditableKey;
  label: string;
  keyboardType?: 'default' | 'phone-pad' | 'email-address';
  autoComplete?: 'name' | 'tel' | 'street-address' | 'postal-code' | 'country' | 'off';
  autoCapitalize?: 'none' | 'words' | 'sentences' | 'characters';
  required?: boolean;
}

/** A simple self-service form over PATCH /auth/me for a subset of profile fields. */
export function ProfileForm({
  title,
  intro,
  fields,
  children,
}: {
  title: string;
  intro?: React.ReactNode;
  fields: ProfileFieldSpec[];
  children?: React.ReactNode;
}) {
  const t = useT(profileStrings);
  const tc = useT(common);
  const online = useOnline();
  const { user, setUser } = useAuth();
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(user, fields));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'success' } | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  if (!user) return null;

  const original = initialValues(user, fields);
  const dirty = fields.some((f) => (values[f.key] ?? '') !== (original[f.key] ?? ''));
  const missing = fields.filter((f) => f.required && !values[f.key]?.trim());

  const save = async () => {
    setShowErrors(true);
    if (missing.length || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const payload = Object.fromEntries(fields.map((f) => [f.key, values[f.key]?.trim() ?? '']));
      const updated = await api.updateMe(payload);
      setUser(updated);
      setValues(initialValues(updated, fields));
      setShowErrors(false);
      setMessage({ text: t('saved'), tone: 'success' });
    } catch (e) {
      setMessage({
        text: e instanceof ApiError && e.isNetwork ? tc('networkError') : errorMessage(e, t('saveFailed')),
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen header={<PageHeader title={title} />}>
        {intro}
        <Card style={{ gap: 14 }}>
          {children}
          {fields.map((field) => (
            <Field
              key={field.key}
              label={field.label}
              value={values[field.key] ?? ''}
              onChangeText={(text) => {
                setValues((v) => ({ ...v, [field.key]: text }));
                setMessage(null);
              }}
              keyboardType={field.keyboardType}
              autoComplete={field.autoComplete}
              autoCapitalize={field.autoCapitalize ?? 'sentences'}
              error={showErrors && field.required && !values[field.key]?.trim() ? t('nameRequired') : undefined}
            />
          ))}
        </Card>
        <FormMessage message={message?.text} tone={message?.tone} />
        <Button title={tc('saveChanges')} icon="checkmark" onPress={save} loading={saving} disabled={!dirty || !online} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

function initialValues(user: User | null, fields: ProfileFieldSpec[]) {
  return Object.fromEntries(fields.map((f) => [f.key, (user?.[f.key] as string | null | undefined) ?? '']));
}
