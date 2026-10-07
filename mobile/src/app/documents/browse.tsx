import { useLocalSearchParams } from 'expo-router';

import { DocumentLibrary } from '@/components/DocumentLibrary';
import type { DocumentCategory } from '@/types';

/** Pre-filtered library pushed from other screens: /documents/browse?boilerModelId=…&issueId=… */
export default function BrowseDocumentsScreen() {
  const params = useLocalSearchParams<{
    q?: string;
    category?: DocumentCategory;
    boilerModelId?: string;
    issueId?: string;
  }>();
  return <DocumentLibrary initial={params} />;
}
