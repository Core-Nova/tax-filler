import { type Href, useRouter } from 'expo-router';
import { DocumentsScreen } from '../../features/firm/components/DocumentsScreen';
import { WebOnlyGate } from '../../features/firm/components/WebOnlyGate';

export default function FirmDocuments() {
  const router = useRouter();
  return (
    <WebOnlyGate screen="documents" path="/firm/documents" back={() => router.back()}>
      <DocumentsScreen onOpen={(type, id) => router.push(`/firm/record/${type}/${id}` as Href)} />
    </WebOnlyGate>
  );
}
