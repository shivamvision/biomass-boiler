import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { EmptyState, PageHeader } from '@/components/ui';
import { useT } from '@/i18n';
import { catalogue } from '@/i18n/strings/catalogue';
import { colors } from '@/theme';

/**
 * In-app viewer for iOS, where WKWebView renders PDFs and Office files from a
 * local file natively. Android hands files to the system viewer instead.
 */
export default function ViewerScreen() {
  const t = useT(catalogue);
  const insets = useSafeAreaInsets();
  const { uri, title } = useLocalSearchParams<{ uri: string; title?: string }>();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
      <PageHeader title={title || t('viewer')} />
      {uri ? (
        <WebView
          source={{ uri }}
          originWhitelist={['file://*']}
          allowFileAccess
          allowingReadAccessToURL={uri.slice(0, uri.lastIndexOf('/') + 1)}
          style={{ flex: 1, backgroundColor: colors.background }}
        />
      ) : (
        <EmptyState icon="document-outline" title={t('nothingToShow')} />
      )}
    </View>
  );
}
