import { Text } from 'react-native';

import { ProfileForm } from '@/components/account/ProfileForm';
import { useT } from '@/i18n';
import { profileStrings } from '@/i18n/strings/account';
import { type } from '@/theme';

export default function AddressScreen() {
  const t = useT(profileStrings);
  return (
    <ProfileForm
      title={t('address')}
      intro={<Text style={type.bodyMuted}>{t('addressIntro')}</Text>}
      fields={[
        { key: 'address_line1', label: t('addressLine1'), autoComplete: 'street-address', autoCapitalize: 'words' },
        { key: 'address_line2', label: t('addressLine2'), autoCapitalize: 'words' },
        { key: 'city', label: t('city'), autoCapitalize: 'words' },
        { key: 'postal_code', label: t('postalCode'), autoComplete: 'postal-code', autoCapitalize: 'characters' },
        { key: 'region', label: t('region'), autoCapitalize: 'words' },
        { key: 'country', label: t('country'), autoComplete: 'country', autoCapitalize: 'words' },
      ]}
    />
  );
}
