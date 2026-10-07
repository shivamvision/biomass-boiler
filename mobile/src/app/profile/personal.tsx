import { Text, View } from 'react-native';

import { ProfileForm } from '@/components/account/ProfileForm';
import { Field } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useT } from '@/i18n';
import { profileStrings } from '@/i18n/strings/account';
import { type } from '@/theme';

export default function PersonalInformationScreen() {
  const t = useT(profileStrings);
  const { user } = useAuth();

  return (
    <ProfileForm
      title={t('personal')}
      fields={[
        { key: 'full_name', label: t('fullName'), autoComplete: 'name', autoCapitalize: 'words', required: true },
        { key: 'phone', label: t('phone'), keyboardType: 'phone-pad', autoComplete: 'tel', autoCapitalize: 'none' },
        { key: 'company', label: t('company'), autoCapitalize: 'words' },
        { key: 'job_title', label: t('jobTitle'), autoCapitalize: 'sentences' },
      ]}>
      <View style={{ gap: 6 }}>
        <Field label={t('email')} icon="mail-outline" value={user?.email ?? ''} editable={false} />
        <Text style={type.small}>{t('emailNote')}</Text>
      </View>
    </ProfileForm>
  );
}
