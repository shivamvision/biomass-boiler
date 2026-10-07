import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { FormMessage } from '@/components/account/AuthLayout';
import { languageLabel, LanguageSheet } from '@/components/account/LanguagePicker';
import { MenuRow, PageHeader, Screen } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useOnline } from '@/hooks/useOnline';
import { useLanguage, useT } from '@/i18n';
import { profileStrings } from '@/i18n/strings/account';
import { common } from '@/i18n/strings/common';
import { ApiError, api, errorMessage } from '@/lib/api';
import { colors, space, type } from '@/theme';

type Pref = 'notify_case_updates' | 'notify_new_cases';

export default function NotificationPreferencesScreen() {
  const t = useT(profileStrings);
  const tc = useT(common);
  const online = useOnline();
  const { user, setUser } = useAuth();
  const { language } = useLanguage();
  const [languageOpen, setLanguageOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: ({ pref, value }: { pref: Pref; value: boolean }) => api.updateMe({ [pref]: value }),
    onMutate: ({ pref, value }) => {
      setError(null);
      if (user) setUser({ ...user, [pref]: value });
      return { previous: user };
    },
    onSuccess: (updated) => setUser(updated),
    onError: (e, _vars, context) => {
      if (context?.previous) setUser(context.previous);
      setError(e instanceof ApiError && e.isNetwork ? tc('networkError') : errorMessage(e, t('saveFailed')));
    },
  });

  if (!user) return null;

  const toggle = (pref: Pref) => (
    <Switch
      value={user[pref]}
      disabled={!online || update.isPending}
      onValueChange={(value) => update.mutate({ pref, value })}
      trackColor={{ false: colors.border, true: colors.primary }}
      thumbColor={colors.white}
      ios_backgroundColor={colors.border}
    />
  );

  return (
    <Screen header={<PageHeader title={t('notifications')} />}>
      <Text style={type.bodyMuted}>{t('prefsIntro')}</Text>
      <View style={{ gap: space.sm }}>
        <MenuRow icon="clipboard-outline" title={t('caseUpdates')} subtitle={t('caseUpdatesSub')} right={toggle('notify_case_updates')} />
        {user.role === 'admin' ? (
          <MenuRow icon="alert-circle-outline" title={t('newCases')} subtitle={t('newCasesSub')} right={toggle('notify_new_cases')} />
        ) : null}
      </View>
      <FormMessage message={error} />

      <Text style={[type.h3, { marginTop: space.sm }]}>{t('appLanguage')}</Text>
      <MenuRow
        icon="globe-outline"
        title={languageLabel(language)}
        subtitle={t('appLanguageSub')}
        onPress={() => setLanguageOpen(true)}
      />
      <LanguageSheet visible={languageOpen} onClose={() => setLanguageOpen(false)} />
    </Screen>
  );
}
