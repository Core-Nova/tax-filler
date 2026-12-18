import { useLocalSearchParams } from 'expo-router';
import { Redirect } from 'expo-router';
import { LegalScreen } from '../../features/legal/components/LegalScreen';
import { isLegalDocument } from '../../features/legal/model/documents';

/** `/legal/terms`, `/legal/privacy`, `/legal/cookies`: public, no sign-in (V08). Another name goes to the start. */
export default function LegalRoute() {
  const { document } = useLocalSearchParams<{ document?: string }>();
  if (!isLegalDocument(document)) return <Redirect href="/" />;
  return <LegalScreen document={document} />;
}
